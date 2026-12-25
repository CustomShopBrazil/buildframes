//! Complemento da WARFRAME Wiki oficial (wiki.warframe.com) para as armas que
//! não aparecem na tabela de drops da DE (Mercado, Dojo, Baro, Liches...).
//!
//! Usa a API do MediaWiki com poucas requisições:
//! 1. `action=query&prop=revisions` em lotes de 50 títulos, só com o id da
//!    revisão atual (barato);
//! 2. para as páginas novas ou que mudaram, busca o wikitext (também em lotes),
//!    recorta a seção `==Acquisition==` e pede à wiki o HTML dela
//!    (`action=parse`), que resolve os templates (`{{cc|...}}`, `{{Transclude}}`);
//! 3. guarda só o texto dos parágrafos e listas (tabelas de fabricação ficam de fora).
//!
//! O texto é da wiki, em inglês, sob a licença CC BY-NC-SA 3.0: quem exibe precisa
//! dar o crédito e o link da página.

use std::{collections::HashMap, sync::LazyLock, time::Duration};

use anyhow::{Context, bail};
use regex::Regex;
use serde::Deserialize;
use serde_json::Value;

/// Versão da extração do texto. Aumente ao mudar `paragraphs`: todas as páginas
/// são relidas na próxima sincronização, mesmo sem revisão nova.
pub const EXTRACTOR_VERSION: &str = "wiki-2";
/// Licença do conteúdo da wiki (vai junto do texto).
pub const LICENSE: &str = "CC BY-NC-SA 3.0";
/// Títulos por consulta (limite do MediaWiki para clientes comuns).
const BATCH: usize = 50;
/// Máximo de parágrafos e de caracteres guardados por página.
const MAX_PARAGRAPHS: usize = 6;
const MAX_CHARS: usize = 1500;

#[derive(Debug, Clone)]
pub struct WikiClient {
    http: reqwest::Client,
    base: String,
    /// Pausa antes de cada requisição (gentileza com a wiki).
    pause: Duration,
}

/// Revisão atual de uma página.
#[derive(Debug, Clone, PartialEq)]
pub struct Revision {
    /// Título final, depois de normalização e redirecionamento.
    pub title: String,
    pub revid: i64,
    /// Só preenchido quando pedido.
    pub wikitext: Option<String>,
}

impl WikiClient {
    pub fn new(base: &str, user_agent: &str) -> Self {
        Self {
            http: reqwest::Client::builder()
                .user_agent(user_agent)
                .timeout(Duration::from_secs(30))
                .build()
                .expect("cliente HTTP"),
            base: base.trim_end_matches('/').to_string(),
            pause: Duration::from_millis(500),
        }
    }

    /// Sem pausa entre requisições (testes).
    pub fn without_pause(mut self) -> Self {
        self.pause = Duration::ZERO;
        self
    }

    pub fn base(&self) -> &str {
        &self.base
    }

    /// URL pública de uma página.
    pub fn page_url(&self, title: &str) -> String {
        format!("{}/w/{}", self.base, encode_title(title))
    }

    async fn call(&self, params: &[(&str, &str)]) -> anyhow::Result<Value> {
        tokio::time::sleep(self.pause).await;
        let url = format!("{}/api.php", self.base);
        let mut form = vec![("format", "json"), ("formatversion", "2")];
        form.extend_from_slice(params);
        let body = form
            .iter()
            .map(|(k, v)| format!("{k}={}", encode_component(v)))
            .collect::<Vec<_>>()
            .join("&");
        let res = self
            .http
            .post(&url)
            .header("Content-Type", "application/x-www-form-urlencoded")
            .body(body)
            .send()
            .await
            .with_context(|| format!("falha HTTP em {url}"))?;
        let status = res.status();
        if !status.is_success() {
            bail!("{url} respondeu {status}");
        }
        let v: Value = res
            .json()
            .await
            .with_context(|| format!("JSON inválido em {url}"))?;
        if let Some(err) = v.get("error") {
            bail!("a wiki recusou a consulta: {err}");
        }
        Ok(v)
    }

    /// Revisão atual de cada título pedido (chave = título como foi pedido).
    /// Títulos sem página ficam de fora.
    pub async fn revisions(
        &self,
        titles: &[String],
        with_content: bool,
    ) -> anyhow::Result<HashMap<String, Revision>> {
        let mut out = HashMap::new();
        let rvprop = if with_content { "ids|content" } else { "ids" };
        for chunk in titles.chunks(BATCH) {
            let joined = chunk.join("|");
            let v = self
                .call(&[
                    ("action", "query"),
                    ("prop", "revisions"),
                    ("rvprop", rvprop),
                    ("rvslots", "main"),
                    ("redirects", "1"),
                    ("titles", &joined),
                ])
                .await?;
            let q: Query = serde_json::from_value(v["query"].clone()).unwrap_or_default();
            let hop = |map: &[FromTo], t: &str| {
                map.iter()
                    .find(|m| m.from == t)
                    .map_or_else(|| t.to_string(), |m| m.to.clone())
            };
            let pages: HashMap<&str, &QPage> =
                q.pages.iter().map(|p| (p.title.as_str(), p)).collect();
            for asked in chunk {
                // pedido → normalizado → redirecionado
                let title = hop(&q.redirects, &hop(&q.normalized, asked));
                let Some(rev) = pages.get(title.as_str()).and_then(|p| p.revisions.first()) else {
                    continue;
                };
                out.insert(
                    asked.clone(),
                    Revision {
                        title,
                        revid: rev.revid,
                        wikitext: rev.slots.as_ref().map(|s| s.main.content.clone()),
                    },
                );
            }
        }
        Ok(out)
    }

    /// HTML de um trecho de wikitext, renderizado pela própria wiki no contexto da página.
    pub async fn render(&self, title: &str, wikitext: &str) -> anyhow::Result<String> {
        let v = self
            .call(&[
                ("action", "parse"),
                ("title", title),
                ("text", wikitext),
                ("contentmodel", "wikitext"),
                ("prop", "text"),
                ("disablelimitreport", "1"),
                ("disableeditsection", "1"),
            ])
            .await?;
        v["parse"]["text"]
            .as_str()
            .map(str::to_string)
            .context("a wiki não devolveu o HTML")
    }

    /// Parágrafos da seção de aquisição de uma página (vazio se ela não tiver).
    pub async fn acquisition(&self, title: &str, wikitext: &str) -> anyhow::Result<Vec<String>> {
        match acquisition_section(wikitext) {
            Some(section) => Ok(paragraphs(&self.render(title, &section).await?)),
            None => Ok(Vec::new()),
        }
    }
}

#[derive(Deserialize, Default)]
struct Query {
    #[serde(default)]
    normalized: Vec<FromTo>,
    #[serde(default)]
    redirects: Vec<FromTo>,
    #[serde(default)]
    pages: Vec<QPage>,
}

#[derive(Deserialize)]
struct FromTo {
    from: String,
    to: String,
}

#[derive(Deserialize)]
struct QPage {
    title: String,
    #[serde(default)]
    revisions: Vec<QRev>,
}

#[derive(Deserialize)]
struct QRev {
    revid: i64,
    slots: Option<QSlots>,
}

#[derive(Deserialize)]
struct QSlots {
    main: QSlot,
}

#[derive(Deserialize)]
struct QSlot {
    #[serde(default)]
    content: String,
}

/// `Kuva Bramma` → `Kuva_Bramma` (o resto codificado para URL).
pub fn encode_title(title: &str) -> String {
    encode_component(&title.replace(' ', "_")).replace("%2F", "/")
}

fn encode_component(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

static HEADING: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?m)^(=+)\s*(.*?)\s*=+\s*$").unwrap());

/// Recorta a seção `==Acquisition==` (até o próximo título do mesmo nível ou maior).
pub fn acquisition_section(wikitext: &str) -> Option<String> {
    let headings: Vec<(usize, usize, usize, String)> = HEADING
        .captures_iter(wikitext)
        .map(|c| {
            let m = c.get(0).unwrap();
            (m.start(), m.end(), c[1].len(), c[2].to_string())
        })
        .collect();
    let (i, &(_, end, level, _)) = headings
        .iter()
        .enumerate()
        .find(|(_, h)| h.3.eq_ignore_ascii_case("Acquisition"))?;
    let stop = headings[i + 1..]
        .iter()
        .find(|h| h.2 <= level)
        .map_or(wikitext.len(), |h| h.0);
    let body = wikitext[end..stop].trim();
    (!body.is_empty()).then(|| body.to_string())
}

static NOISE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r#"(?s)<(style|script)\b.*?</(?:style|script)>|<sup\b[^>]*class="[^"]*reference[^"]*"[^>]*>.*?</sup>|<strong class="error">.*?</strong>"#,
    )
    .unwrap()
});
/// Moedas (`{{cc|...}}`, `{{pc|...}}`, `{{dc|...}}`, `{{sc|...}}`): um trecho escondido
/// ("25,000 Credits") seguido do ícone e do número. Fica o escondido; se ele só tiver
/// o número (Ducats), o nome vem do título do link do ícone.
static CURRENCY: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"(?s)<b\b[^>]*>(?:<span class="textSelect">)?<span style="display:none" class="sortkey[^"]*">(.*?)</span>(.*?)</b>"#)
        .unwrap()
});
static LINK_TITLE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"title="([^"]+)""#).unwrap());

fn currency(c: &regex::Captures) -> String {
    let hidden = unescape(&TAG.replace_all(&c[1], ""));
    let hidden = hidden.trim();
    if hidden.chars().any(char::is_alphabetic) {
        return hidden.to_string();
    }
    match LINK_TITLE.captures(&c[2]) {
        Some(t) => format!("{hidden} {}", unescape(&t[1])),
        None => hidden.to_string(),
    }
}
static BLOCK: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?s)<(p|li)\b[^>]*>(.*?)</(?:p|li)>").unwrap());
static BREAK: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)<br\s*/?>").unwrap());
static TAG: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"<[^>]+>").unwrap());

fn unescape(s: &str) -> String {
    s.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#039;", "'")
        .replace("&nbsp;", " ")
        .replace("&#160;", " ")
        .replace("&amp;", "&")
}

/// Texto dos parágrafos e itens de lista do HTML, sem tabelas nem notas de rodapé.
pub fn paragraphs(html: &str) -> Vec<String> {
    let h = NOISE.replace_all(html, "");
    let h = CURRENCY.replace_all(&h, currency);
    let h = remove_tables(&h);
    let mut out = Vec::new();
    let mut total = 0;
    for c in BLOCK.captures_iter(&h) {
        let text = unescape(&TAG.replace_all(&BREAK.replace_all(&c[2], " "), ""));
        let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
        if text.is_empty() {
            continue;
        }
        total += text.len();
        out.push(text);
        if out.len() >= MAX_PARAGRAPHS || total >= MAX_CHARS {
            break;
        }
    }
    out
}

/// Tira as tabelas, inclusive as aninhadas.
fn remove_tables(h: &str) -> String {
    let mut out = String::with_capacity(h.len());
    let mut depth = 0usize;
    let mut rest = h;
    loop {
        let open = rest.find("<table");
        let close = rest.find("</table>");
        match (open, close) {
            (Some(o), c) if c.is_none_or(|c| o < c) => {
                if depth == 0 {
                    out.push_str(&rest[..o]);
                }
                depth += 1;
                rest = &rest[o + "<table".len()..];
            }
            (_, Some(c)) => {
                if depth == 0 {
                    out.push_str(&rest[..c]);
                }
                depth = depth.saturating_sub(1);
                rest = &rest[c + "</table>".len()..];
            }
            _ => {
                if depth == 0 {
                    out.push_str(rest);
                }
                return out;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAGE: &str = "{{Weapon infobox}}\nIntro.\n\n==Characteristics==\n* x\n\n==Acquisition==\nA fully built Braton can be purchased from the [[Market]].\n\n===Blueprint===\nStill acquisition.\n\n==Notes==\nnope\n";

    #[test]
    fn recorta_a_secao_de_aquisicao_com_subtitulos() {
        let s = acquisition_section(PAGE).unwrap();
        assert!(s.starts_with("A fully built Braton"));
        assert!(s.contains("===Blueprint===\nStill acquisition."));
        assert!(!s.contains("nope"));
        assert_eq!(acquisition_section("==Notes==\nx"), None);
        assert_eq!(acquisition_section("==Acquisition==\n\n==Notes==\nx"), None);
    }

    #[test]
    fn so_paragrafos_e_listas_sem_tabelas() {
        let html = r#"<div class="mw-parser-output"><p>The <a href="/w/Hek">Hek</a>'s blueprint can be purchased from the <a href="/w/Market">Market</a>.<sup class="reference">[1]</sup></p>
<table class="foundry"><tr><td><table><tr><td><p>dentro</p></td></tr></table></td></tr><tr><td><p>15,000</p></td></tr></table>
<ul><li>Drops from <b>Vor</b> &amp; friends<br/>twice</li></ul><p> </p><style>.x{}</style></div>"#;
        assert_eq!(
            paragraphs(html),
            [
                "The Hek's blueprint can be purchased from the Market.",
                "Drops from Vor & friends twice"
            ]
        );
    }

    #[test]
    fn moedas_ficam_com_o_nome() {
        // trecho real do {{cc|25,000}} renderizado pela wiki
        let html = r#"<p>Market for <b class="creditCon"><span class="textSelect"><span style="display:none" class="sortkey">25,000&#160;<a href="/w/Credits" title="Credits">Credits</a></span><span class="mobile-hidden"><span typeof="mw:File"><a href="/w/Credits"><img src="/x.png" /></a></span>&#160;<span class="creditValue">25,000</span></span></span></b>.</p>"#;
        assert_eq!(paragraphs(html), ["Market for 25,000 Credits."]);
    }

    #[test]
    fn ducats_e_standing() {
        // trechos reais do {{dc|610}} e do {{sc|125,000}}
        let html = r#"<p>for <b><span style="display:none" class="sortkey mobile-hidden">610&#160;</span><span><span typeof="mw:File"><a href="/w/Ducats" title="Ducats"><img src="/d.png" /></a></span>&#160;610</span></b> or <b><span style="display:none" class="sortkey">125,000&#160;<a href="/w/Standing" title="Standing">Standing</a></span><span class="mobile-hidden"><span class="icon"><a href="/w/Standing" title="Standing"><img src="/s.png" /></a></span>&#160;125,000</span></b> from <strong class="error"><span>Lua error in Module:Tooltips</span></strong>Vor.</p>"#;
        assert_eq!(
            paragraphs(html),
            ["for 610 Ducats or 125,000 Standing from Vor."]
        );
    }

    #[test]
    fn limita_o_tamanho() {
        let html = "<p>a</p>".repeat(20);
        assert_eq!(paragraphs(&html).len(), MAX_PARAGRAPHS);
    }

    #[test]
    fn titulos_na_url() {
        assert_eq!(encode_title("Kuva Bramma"), "Kuva_Bramma");
        assert_eq!(encode_title("Ack & Brunt"), "Ack_%26_Brunt");
        let wiki = WikiClient::new("https://wiki.warframe.com/", "teste");
        assert_eq!(
            wiki.page_url("Thief's Wit"),
            "https://wiki.warframe.com/w/Thief%27s_Wit"
        );
    }
}

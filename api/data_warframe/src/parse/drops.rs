//! Tabela de drops oficial da DE (`https://www.warframe.com/droptables`).
//!
//! É uma página HTML gerada, com uma seção por tipo de fonte (`<h3 id="...">` seguido
//! de uma `<table>`). Cada seção usa linhas de cabeçalho (`<th>`) para dizer de onde
//! vem o drop (missão, relíquia, inimigo, bounty) e linhas de dados (`<td>`) com o
//! item e a chance. As seções "...ByDrop" repetem as "...ByAvatar" agrupadas pelo
//! item e são ignoradas.

use std::sync::LazyLock;

use regex::Regex;
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Drop {
    /// Id da seção na página: `missionRewards`, `relicRewards`, `modByAvatar`...
    pub section: String,
    /// Missão, relíquia, inimigo ou bounty.
    pub source: String,
    /// Rotação (`Rotation A`), estágio (`Stage 2`) ou refinamento da relíquia (`Intact`).
    pub detail: Option<String>,
    /// Nome do item como a DE escreve (em inglês).
    pub item: String,
    /// `Common`, `Uncommon`, `Rare`, `Legendary`...
    pub rarity: Option<String>,
    /// Chance do item, em %, depois que a fonte já deu um drop.
    pub chance: f64,
    /// Chance de a fonte (inimigo) dar um drop dessa tabela, em %.
    pub source_chance: Option<f64>,
}

static SECTION: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"(?s)<h3 id="([A-Za-z]+)">.*?</h3>\s*<table>(.*?)</table>"#).unwrap()
});
static ROW: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?s)<tr[^>]*>(.*?)</tr>").unwrap());
static CELL: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?s)<(th|td)[^>]*>(.*?)</t[hd]>").unwrap());
static CHANCE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(?:([A-Za-z].*?)\s*\()?([\d.,]+)%\)?$").unwrap());
static ROTATION: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(Rotation [A-Z]|Stage \d+|Final stage)\b").unwrap());
static TRAILING: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(.*\S)\s*\(([^()]+)\)$").unwrap());
static TAG: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"<[^>]+>").unwrap());

/// Seções repetidas (os mesmos drops agrupados pelo item).
fn skipped(section: &str) -> bool {
    section.ends_with("ByDrop")
}

#[derive(PartialEq)]
enum Kind {
    Th,
    Td,
    Empty,
}

fn text(raw: &str) -> String {
    let t = TAG.replace_all(raw, "");
    let t = t
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#039;", "'")
        .replace("&nbsp;", " ");
    t.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// `Uncommon (12.50%)` → (`Uncommon`, 12.5); `15.00%` → (None, 15).
fn chance(s: &str) -> Option<(Option<String>, f64)> {
    let c = CHANCE.captures(s.trim())?;
    let value = c[2].replace(',', "").parse().ok()?;
    Some((c.get(1).map(|r| r.as_str().to_string()), value))
}

/// `Mod Drop Chance: 3.00%` → 3.
fn header_chance(s: &str) -> Option<f64> {
    chance(s.rsplit(':').next()?.trim()).map(|(_, v)| v)
}

/// Lê a página inteira.
pub fn parse(html: &str) -> Vec<Drop> {
    let mut out = Vec::new();
    for sec in SECTION.captures_iter(html) {
        let section = &sec[1];
        if skipped(section) {
            continue;
        }
        let mut source: Option<String> = None;
        let mut detail: Option<String> = None;
        let mut source_chance: Option<f64> = None;
        for row in ROW.captures_iter(&sec[2]) {
            let cells: Vec<(Kind, String)> = CELL
                .captures_iter(&row[1])
                .map(|c| {
                    let t = text(&c[2]);
                    let kind = match (&c[1], t.is_empty()) {
                        (_, true) => Kind::Empty,
                        ("th", _) => Kind::Th,
                        _ => Kind::Td,
                    };
                    (kind, t)
                })
                .collect();
            let kinds: Vec<&Kind> = cells.iter().map(|(k, _)| k).collect();
            match kinds.as_slice() {
                // linha em branco: fim do bloco
                [Kind::Empty] => {
                    source = None;
                    detail = None;
                    source_chance = None;
                }
                // título do bloco ou rotação
                [Kind::Th] | [Kind::Th, Kind::Empty] => {
                    let t = &cells[0].1;
                    if ROTATION.is_match(t) && source.is_some() {
                        detail = Some(t.clone());
                    } else {
                        let (name, refinement) = split_trailing(section, t);
                        source = Some(name);
                        detail = refinement;
                        source_chance = None;
                    }
                }
                // estágio de bounty
                [Kind::Empty, Kind::Th] => detail = Some(cells[1].1.clone()),
                // inimigo + chance de drop da tabela
                [Kind::Th, Kind::Th] => {
                    source = Some(cells[0].1.clone());
                    detail = None;
                    source_chance = header_chance(&cells[1].1);
                }
                [Kind::Td, Kind::Td] | [Kind::Empty, Kind::Td, Kind::Td] => {
                    let n = cells.len();
                    let (Some(src), Some((rarity, value))) = (&source, chance(&cells[n - 1].1))
                    else {
                        continue;
                    };
                    out.push(Drop {
                        section: section.to_string(),
                        source: src.clone(),
                        detail: detail.clone(),
                        item: cells[n - 2].1.clone(),
                        rarity,
                        chance: value,
                        source_chance,
                    });
                }
                _ => {}
            }
        }
    }
    out
}

/// Relíquias vêm como `Axi A1 Relic (Intact)`: separa o refinamento.
fn split_trailing(section: &str, title: &str) -> (String, Option<String>) {
    if section == "relicRewards"
        && let Some(c) = TRAILING.captures(title)
    {
        return (c[1].to_string(), Some(c[2].to_string()));
    }
    (title.to_string(), None)
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAGE: &str = r#"
<h3 id="missionRewards">Missions:</h3>
<table>
<tr><th colspan="2">Mercury/Apollodorus (Survival)</th></tr><tr><th colspan="2">Rotation A</th></tr><tr><td>100 Endo</td><td>Common (50.00%)</td></tr><tr><th colspan="2">Rotation B</th></tr><tr><td>Serration</td><td>Rare (7.69%)</td></tr><tr class="blank-row"><td class="blank-row" colspan="2"></td></tr>
<tr><th colspan="2">Earth/E Prime (Exterminate)</th></tr><tr><td>Ack &amp; Brunt Blueprint</td><td>Uncommon (12,000.00%)</td></tr>
</table>
<h3 id="relicRewards">Relics:</h3>
<table>
<tr><th colspan="2">Axi A1 Relic (Intact)</th></tr><tr><td>Braton Prime Stock</td><td>Uncommon (25.33%)</td></tr>
</table>
<h3 id="transientRewards">Dynamic Location Rewards:</h3>
<table>
<tr><th colspan="2">Arbitrations</th></tr><tr><th>Rotation A</th><td></td></tr><tr><td>Vitus Essence</td><td>Rare (9.00%)</td></tr>
</table>
<h3 id="cetusRewards">Cetus Bounty Rewards:</h3>
<table>
<tr><th colspan="3">Level  5 - 15 Cetus Bounty</th></tr><tr><td></td><th colspan="2">Stage 1</th></tr><tr><td></td><td>Redirection</td><td>Uncommon (20.00%)</td></tr>
</table>
<h3 id="modByAvatar">Mod Drops by Source:</h3>
<table>
<tr><th>Tusk Thumper</th><th colspan="2">Mod Drop Chance: 15.00%</th></tr><tr><td></td><td>Target Acquired</td><td>Uncommon (12.50%)</td></tr><tr class="blank-row"><td class="blank-row" colspan="3"></td></tr>
</table>
<h3 id="modByDrop">Mod Drops by Mod:</h3>
<table>
<tr><th colspan="3">Target Acquired</th></tr>
<tr><th>Source</th><th>Mod Drop Chance</th><th>Chance</th></tr>
<tr><td>Tusk Thumper</td><td>15.00%</td><td>Uncommon (12.50%)</td></tr>
</table>
"#;

    #[test]
    fn le_as_secoes_e_ignora_as_repetidas() {
        let d = parse(PAGE);
        assert_eq!(d.len(), 7, "{d:#?}");
        assert!(d.iter().all(|x| x.section != "modByDrop"));
    }

    #[test]
    fn missao_com_rotacao() {
        let d = parse(PAGE);
        let s = d.iter().find(|x| x.item == "Serration").unwrap();
        assert_eq!(s.source, "Mercury/Apollodorus (Survival)");
        assert_eq!(s.detail.as_deref(), Some("Rotation B"));
        assert_eq!(s.rarity.as_deref(), Some("Rare"));
        assert_eq!(s.chance, 7.69);
        // novo bloco zera a rotação; entidades HTML e milhar
        let ack = d
            .iter()
            .find(|x| x.item == "Ack & Brunt Blueprint")
            .unwrap();
        assert_eq!(ack.detail, None);
        assert_eq!(ack.chance, 12000.0);
    }

    #[test]
    fn reliquia_separa_o_refinamento() {
        let d = parse(PAGE);
        let r = d.iter().find(|x| x.section == "relicRewards").unwrap();
        assert_eq!(r.source, "Axi A1 Relic");
        assert_eq!(r.detail.as_deref(), Some("Intact"));
    }

    #[test]
    fn rotacao_dinamica_bounty_e_inimigo() {
        let d = parse(PAGE);
        let v = d.iter().find(|x| x.item == "Vitus Essence").unwrap();
        assert_eq!(
            (v.source.as_str(), v.detail.as_deref()),
            ("Arbitrations", Some("Rotation A"))
        );
        let b = d.iter().find(|x| x.item == "Redirection").unwrap();
        assert_eq!(b.source, "Level 5 - 15 Cetus Bounty");
        assert_eq!(b.detail.as_deref(), Some("Stage 1"));
        let t = d.iter().find(|x| x.item == "Target Acquired").unwrap();
        assert_eq!(t.source, "Tusk Thumper");
        assert_eq!(t.source_chance, Some(15.0));
        assert_eq!(t.chance, 12.5);
    }

    #[test]
    fn chances() {
        assert_eq!(
            chance("Very Common (100.00%)"),
            Some((Some("Very Common".into()), 100.0))
        );
        assert_eq!(chance("15.00%"), Some((None, 15.0)));
        assert_eq!(
            chance("Beyond Legendary (Under Review) (0.00%)"),
            Some((Some("Beyond Legendary (Under Review)".into()), 0.0))
        );
        assert_eq!(chance("abc"), None);
        assert_eq!(
            header_chance("Blueprint/Item Drop Chance: 3.00%"),
            Some(3.0)
        );
    }
}

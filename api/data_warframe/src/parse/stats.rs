//! Converte os textos de efeito dos mods (`levelStats`) em números.
//!
//! Todo texto vira um **modelo** com lacunas (`+{0}% Damage`) e os **números de
//! cada rank** (`[[15], [30], ...]`). Isso funciona para qualquer efeito. Quando o
//! texto segue um padrão conhecido, extraímos também campos estruturados:
//!
//! - `stat`: `+15% Damage` → stat `damage`, unidade `percent`, valor 15
//! - `triggered`: `On Kill:\n+30% Multishot for 20s. Stacks up to 4x.`
//!   → gatilho `kill`, stat `multishot`, valor 30, duração 20, acúmulos 4
//! - `text`: qualquer outro formato (só modelo + números)

use std::sync::LazyLock;

use regex::Regex;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum EffectKind {
    /// Um único atributo com valor numérico (`+15% Damage`).
    Stat,
    /// Atributo ativado por um evento (`On Kill: ...`).
    Triggered,
    /// Formato livre: só o modelo e os números.
    Text,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Unit {
    Percent,
    Seconds,
    Meters,
    Multiplier,
    Flat,
}

/// Valores estruturados de um efeito em um rank.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RankValue {
    /// Valor com sinal (`-75% ...` → -75).
    pub value: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_s: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_stacks: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Effect {
    pub kind: EffectKind,
    /// Texto sem as tags de cor/ícone, com os números trocados por `{0}`, `{1}`...
    pub template: String,
    /// Todos os números do texto, na ordem em que aparecem, para cada rank.
    pub values: Vec<Vec<f64>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stat: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unit: Option<Unit>,
    /// Tipos de dano citados no texto (`heat`, `cold`...), a partir das tags da DE.
    #[serde(skip_serializing_if = "Vec::is_empty", default)]
    pub damage_types: Vec<String>,
    /// Evento que ativa o efeito (`kill`, `reload`...), em efeitos `triggered`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub trigger: Option<String>,
    /// Condição extra (`when Aiming` → `aiming`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub condition: Option<String>,
    /// Observação entre parênteses no fim (`x{1} for Bows`, `Use with Caution`);
    /// o valor principal vale no caso geral.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    /// A DE marca com `<LOWER_IS_BETTER>` valores em que menor é melhor (ex.: cooldown).
    #[serde(skip_serializing_if = "std::ops::Not::not", default)]
    pub lower_is_better: bool,
    /// Valores estruturados por rank (só em `stat` e `triggered`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ranks: Option<Vec<RankValue>>,
}

static TAG: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"<([A-Z_]+)>").unwrap());
static NUMBER: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?").unwrap());
static SPACES: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[ \t]+").unwrap());

// Os padrões são aplicados sobre o modelo (números já trocados por {n}).
const STAT_NAME: &str = r"[A-Za-z][A-Za-z '\-/]*?";
static STAT: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(
        r"^(?P<sign>[+-]?)\{{(?P<val>\d+)\}}(?P<unit>%|s|m|x)? (?:to )?(?P<stat>{STAT_NAME})(?: when (?P<cond>[A-Za-z ]+?))?(?: \((?P<note>[^()]+)\))?\.?$"
    ))
    .unwrap()
});
static TRIGGERED: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(&format!(
        r"^On (?P<trigger>[A-Za-z ]+):\n(?P<sign>[+-]?)\{{(?P<val>\d+)\}}(?P<unit>%|s|m|x)? (?P<stat>{STAT_NAME})(?: when (?P<cond>[A-Za-z ]+?))?(?: for \{{(?P<dur>\d+)\}}s)?\.?(?: Stacks up to \{{(?P<stk>\d+)\}}x\.?)?$"
    ))
    .unwrap()
});

/// Nome legível dos tipos de dano a partir das tags de cor da DE.
fn damage_type(tag: &str) -> Option<&'static str> {
    Some(match tag {
        "DT_IMPACT_COLOR" => "impact",
        "DT_PUNCTURE_COLOR" => "puncture",
        "DT_SLASH_COLOR" => "slash",
        "DT_FIRE_COLOR" => "heat",
        "DT_FREEZE_COLOR" => "cold",
        "DT_ELECTRICITY_COLOR" => "electricity",
        "DT_POISON_COLOR" => "toxin",
        "DT_EXPLOSION_COLOR" => "blast",
        "DT_CORROSIVE_COLOR" => "corrosive",
        "DT_GAS_COLOR" => "gas",
        "DT_MAGNETIC_COLOR" => "magnetic",
        "DT_RADIATION_COLOR" => "radiation",
        "DT_VIRAL_COLOR" => "viral",
        "DT_SENTIENT_COLOR" => "tau",
        "DT_RADIANT_COLOR" => "void",
        _ => return None,
    })
}

/// Uma linha de texto já limpa: modelo, números e metadados das tags.
struct Line {
    template: String,
    values: Vec<f64>,
    damage_types: Vec<String>,
    lower_is_better: bool,
}

fn clean(text: &str) -> Line {
    let mut damage_types = Vec::new();
    let mut lower_is_better = false;
    for cap in TAG.captures_iter(text) {
        let tag = &cap[1];
        if tag == "LOWER_IS_BETTER" {
            lower_is_better = true;
        } else if let Some(dt) = damage_type(tag)
            && !damage_types.iter().any(|d| d == dt)
        {
            damage_types.push(dt.to_string());
        }
    }
    let text = TAG.replace_all(text, "").replace("\r\n", "\n");
    let text: String = text
        .split('\n')
        .map(|l| SPACES.replace_all(l.trim(), " ").into_owned())
        .collect::<Vec<_>>()
        .join("\n");

    let mut values = Vec::new();
    let mut i = 0;
    let template = NUMBER
        .replace_all(text.trim(), |c: &regex::Captures| {
            values.push(c[0].replace(',', "").parse::<f64>().unwrap_or_default());
            let placeholder = format!("{{{i}}}");
            i += 1;
            placeholder
        })
        .into_owned();
    Line {
        template,
        values,
        damage_types,
        lower_is_better,
    }
}

fn unit(u: Option<regex::Match>) -> Unit {
    match u.map(|m| m.as_str()) {
        Some("%") => Unit::Percent,
        Some("s") => Unit::Seconds,
        Some("m") => Unit::Meters,
        Some("x") => Unit::Multiplier,
        _ => Unit::Flat,
    }
}

/// `Critical Chance` → `critical_chance`
pub fn snake(s: &str) -> String {
    s.split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(str::to_ascii_lowercase)
        .collect::<Vec<_>>()
        .join("_")
}

fn index(caps: &regex::Captures, name: &str) -> Option<usize> {
    caps.name(name).and_then(|m| m.as_str().parse().ok())
}

/// Monta um efeito a partir das linhas equivalentes de cada rank.
fn effect(lines: Vec<Line>) -> Effect {
    let first = &lines[0];
    let template = first.template.clone();
    let values: Vec<Vec<f64>> = lines.iter().map(|l| l.values.clone()).collect();
    let mut e = Effect {
        kind: EffectKind::Text,
        template: template.clone(),
        values: values.clone(),
        stat: None,
        unit: None,
        damage_types: first.damage_types.clone(),
        trigger: None,
        condition: None,
        note: None,
        lower_is_better: first.lower_is_better,
        ranks: None,
    };
    // Só estruturamos quando o modelo é o mesmo em todos os ranks
    if lines.iter().any(|l| l.template != template) {
        return e;
    }

    let (caps, kind) = if let Some(c) = TRIGGERED.captures(&template) {
        (c, EffectKind::Triggered)
    } else if let Some(c) = STAT.captures(&template) {
        // um stat simples tem um único número (mais os da observação, se houver)
        let in_note = c
            .name("note")
            .map_or(0, |n| n.as_str().matches('{').count());
        if first.values.len() != 1 + in_note {
            return e;
        }
        (c, EffectKind::Stat)
    } else {
        return e;
    };

    let sign = if &caps["sign"] == "-" { -1.0 } else { 1.0 };
    let (val, dur, stk) = (
        index(&caps, "val"),
        index(&caps, "dur"),
        index(&caps, "stk"),
    );
    let at = |row: &Vec<f64>, i: Option<usize>| i.and_then(|i| row.get(i).copied());
    e.ranks = Some(
        values
            .iter()
            .map(|row| RankValue {
                value: at(row, val).unwrap_or_default() * sign,
                duration_s: at(row, dur),
                max_stacks: at(row, stk),
            })
            .collect(),
    );
    e.kind = kind;
    e.stat = Some(snake(&caps["stat"]));
    e.unit = Some(unit(caps.name("unit")));
    e.trigger = caps.name("trigger").map(|m| snake(m.as_str()));
    e.condition = caps.name("cond").map(|m| snake(m.as_str()));
    e.note = caps.name("note").map(|m| m.as_str().to_string());
    e
}

/// Converte os `levelStats` da DE (ranks → linhas de texto) em efeitos.
pub fn parse_level_stats(level_stats: &[Vec<String>]) -> Vec<Effect> {
    let lines_per_rank = level_stats.iter().map(Vec::len).max().unwrap_or(0);
    (0..lines_per_rank)
        .filter_map(|i| {
            let lines: Vec<Line> = level_stats
                .iter()
                .filter_map(|rank| rank.get(i))
                .map(|t| clean(t))
                .collect();
            (!lines.is_empty()).then(|| effect(lines))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ranks(texts: &[&str]) -> Vec<Vec<String>> {
        texts.iter().map(|t| vec![t.to_string()]).collect()
    }

    fn single(texts: &[&str]) -> Effect {
        let mut effects = parse_level_stats(&ranks(texts));
        assert_eq!(effects.len(), 1);
        effects.remove(0)
    }

    fn values(e: &Effect) -> Vec<f64> {
        e.ranks.as_ref().unwrap().iter().map(|r| r.value).collect()
    }

    #[test]
    fn stat_percentual() {
        let e = single(&["+15% Damage", "+30% Damage", "+165% Damage"]);
        assert_eq!(e.kind, EffectKind::Stat);
        assert_eq!(e.template, "+{0}% Damage");
        assert_eq!(e.stat.as_deref(), Some("damage"));
        assert_eq!(e.unit, Some(Unit::Percent));
        assert_eq!(values(&e), vec![15.0, 30.0, 165.0]);
    }

    #[test]
    fn stat_negativo_mantem_o_sinal() {
        let e = single(&[
            "-10% Status Duration on Self",
            "-75% Status Duration on Self",
        ]);
        assert_eq!(e.stat.as_deref(), Some("status_duration_on_self"));
        assert_eq!(values(&e), vec![-10.0, -75.0]);
    }

    #[test]
    fn stat_com_tipo_de_dano() {
        let e = single(&["+60% <DT_FIRE_COLOR>Heat Resistance"]);
        assert_eq!(e.template, "+{0}% Heat Resistance");
        assert_eq!(e.stat.as_deref(), Some("heat_resistance"));
        assert_eq!(e.damage_types, vec!["heat"]);
    }

    #[test]
    fn stat_em_metros_e_segundos() {
        assert_eq!(single(&["+42m Loot Radar"]).unit, Some(Unit::Meters));
        let e = single(&["+8s to Hacking"]);
        assert_eq!(
            (e.stat.as_deref(), e.unit),
            (Some("hacking"), Some(Unit::Seconds))
        );
    }

    #[test]
    fn stat_com_observacao_entre_parenteses() {
        let e = &parse_level_stats(&[
            vec!["+15% Fire Rate (x2 for Bows)".into()],
            vec!["+60% Fire Rate (x2 for Bows)".into()],
        ])[0];
        assert_eq!(e.kind, EffectKind::Stat);
        assert_eq!(e.stat.as_deref(), Some("fire_rate"));
        assert_eq!(e.note.as_deref(), Some("x{1} for Bows"));
        assert_eq!(e.ranks.as_ref().unwrap()[1].value, 60.0);
    }

    #[test]
    fn stat_com_condicao() {
        let e = single(&["+60% Critical Chance when Aiming"]);
        assert_eq!(e.stat.as_deref(), Some("critical_chance"));
        assert_eq!(e.condition.as_deref(), Some("aiming"));
    }

    #[test]
    fn efeito_com_gatilho_duracao_e_acumulos() {
        let e = single(&[
            "On Kill:\r\n+5% Multishot for 20s. Stacks up to 4x.",
            "On Kill:\r\n+30% Multishot for 20s. Stacks up to 4x.",
        ]);
        assert_eq!(e.kind, EffectKind::Triggered);
        assert_eq!(e.trigger.as_deref(), Some("kill"));
        assert_eq!(e.stat.as_deref(), Some("multishot"));
        assert_eq!(
            e.ranks.unwrap()[1],
            RankValue {
                value: 30.0,
                duration_s: Some(20.0),
                max_stacks: Some(4.0)
            }
        );
    }

    #[test]
    fn efeito_com_gatilho_e_condicao() {
        let e = single(&["On Kill:\r\n+99% Critical Damage when Aiming for 9s"]);
        assert_eq!(e.trigger.as_deref(), Some("kill"));
        assert_eq!(e.condition.as_deref(), Some("aiming"));
        assert_eq!(e.ranks.unwrap()[0].duration_s, Some(9.0));
    }

    #[test]
    fn texto_livre_ainda_tem_os_numeros() {
        let e = single(&[
            "Health Orbs grant 100 Armor, stacking up to 3x. Taking damage will consume a stack after 3s.",
            "Health Orbs grant 450 Armor, stacking up to 3x. Taking damage will consume a stack after 3s.",
        ]);
        assert_eq!(e.kind, EffectKind::Text);
        assert_eq!(
            e.template,
            "Health Orbs grant {0} Armor, stacking up to {1}x. Taking damage will consume a stack after {2}s."
        );
        assert_eq!(e.values, vec![vec![100.0, 3.0, 3.0], vec![450.0, 3.0, 3.0]]);
        assert!(e.ranks.is_none());
    }

    #[test]
    fn numeros_com_milhar_e_decimal() {
        let e = single(&["Lethal ground attacks deal +1,000 damage in 1.5m"]);
        assert_eq!(e.values, vec![vec![1000.0, 1.5]]);
    }

    #[test]
    fn lower_is_better_e_tags_de_icone() {
        let e = single(&["Become invulnerable for 3s. <LOWER_IS_BETTER>7s cooldown."]);
        assert!(e.lower_is_better);
        assert!(!e.template.contains('<'));
    }

    #[test]
    fn varias_linhas_viram_varios_efeitos() {
        let stats = vec![
            vec![
                "+10% Shield Recharge".to_string(),
                "-5% Shield Recharge Delay".to_string(),
            ],
            vec![
                "+60% Shield Recharge".to_string(),
                "-30% Shield Recharge Delay".to_string(),
            ],
        ];
        let effects = parse_level_stats(&stats);
        assert_eq!(effects.len(), 2);
        assert_eq!(values(&effects[1]), vec![-5.0, -30.0]);
    }

    #[test]
    fn modelo_diferente_entre_ranks_nao_estrutura() {
        let e = single(&["+10% Damage", "+20% Damage and +5% Range"]);
        assert_eq!(e.kind, EffectKind::Text);
        assert_eq!(e.values, vec![vec![10.0], vec![20.0, 5.0]]);
    }

    #[test]
    fn sem_level_stats() {
        assert!(parse_level_stats(&[]).is_empty());
    }
}

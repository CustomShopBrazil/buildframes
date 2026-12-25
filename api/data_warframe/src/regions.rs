//! De que região (ou loja, clã, evento...) vem cada item.
//!
//! Usa duas evidências: a tabela de drops da DE (seção e fonte de cada linha) e, para
//! os itens fora dela, o texto de aquisição da wiki oficial.

use std::{collections::BTreeSet, sync::LazyLock};

use regex::Regex;

/// Fontes genéricas: só valem se nenhuma linha disser o lugar.
const GENERIC: [&str; 3] = ["enemies", "special", "event"];
/// Sem nenhuma pista.
pub const OTHER: &str = "other";

/// Começo da fonte (antes da "/") → região, em `missionRewards`.
const MISSIONS: [(&str, &str); 29] = [
    ("Fornax", "tau"),
    ("Höllvania", "hollvania"),
    ("Zariman", "zariman"),
    ("Duviri", "duviri"),
    ("Dark Refractory", "old_peace"),
    ("Perita", "old_peace"),
    ("Veil Proxima", "railjack"),
    ("Sanctuary", "sanctuary"),
    ("Mercury", "mercury"),
    ("Venus", "venus"),
    ("Earth", "earth"),
    ("Lua", "lua"),
    ("Mars", "mars"),
    ("Deimos", "deimos"),
    ("Phobos", "phobos"),
    ("Ceres", "ceres"),
    ("Jupiter", "jupiter"),
    ("Europa", "europa"),
    ("Saturn", "saturn"),
    ("Uranus", "uranus"),
    ("Neptune", "neptune"),
    ("Pluto", "pluto"),
    ("Sedna", "sedna"),
    ("Eris", "eris"),
    ("Void", "void"),
    ("Kuva Fortress", "kuva_fortress"),
    ("Event", "event"),
    ("Recall", "event"),
    ("", "special"),
];
/// Missões de Deimos que ficam nos laboratórios do Albrecht (Sanctum Anatomica).
const SANCTUM_NODES: [&str; 6] = ["Cambire", "Munio", "Persto", "Armatus", "Effervo", "Nex"];

/// Trecho da fonte → região, nas chaves, recompensas dinâmicas e inimigos.
const SOURCES: [(&str, &str); 13] = [
    ("Void Storm", "railjack"),
    ("Duviri", "duviri"),
    ("Kullervo", "duviri"),
    ("Descendia", "old_peace"),
    ("Nokko", "fortuna"),
    ("Orb Vallis", "fortuna"),
    ("Exploiter Orb", "fortuna"),
    ("Raknoid", "fortuna"),
    ("Tusk Thumper", "cetus"),
    ("Ghoul", "cetus"),
    ("Baro Void-Signal", "baro"),
    ("Operation:", "event"),
    ("Kuva Lich", "enemies"),
];

fn mission(source: &str) -> &'static str {
    // o nó do Conclave é só o cenário da partida
    if source.ends_with("(Conclave)") {
        return "special";
    }
    let node = source.split_once('/').map_or("", |(_, n)| n);
    if source.starts_with("Deimos/") && SANCTUM_NODES.iter().any(|n| node.starts_with(n)) {
        return "sanctum";
    }
    MISSIONS
        .iter()
        .find(|(prefix, _)| source.starts_with(prefix))
        .map_or("special", |(_, r)| r)
}

/// Região de uma linha da tabela de drops.
pub fn from_drop(section: &str, source: &str) -> &'static str {
    match section {
        "cetusRewards" => "cetus",
        "solarisRewards" => "fortuna",
        "deimosRewards" => "deimos",
        "zarimanRewards" => "zariman",
        "entratiLabRewards" => "sanctum",
        "hexRewards" => "hollvania",
        "tauRewards" => "tau",
        "relicRewards" => "relics",
        "missionRewards" => mission(source),
        _ => SOURCES
            .iter()
            .find(|(part, _)| source.contains(part))
            .map_or(
                if section.ends_with("ByAvatar") {
                    "enemies"
                } else {
                    "special"
                },
                |(_, r)| r,
            ),
    }
}

static TEXT_RULES: LazyLock<Vec<(&str, Regex)>> = LazyLock::new(|| {
    [
        ("tau", r"\bTau\b|Fornax"),
        ("hollvania", r"Höllvania|The Hex\b|Technocyte Coda"),
        ("sanctum", r"\bCavia\b|Sanctum|Albrecht"),
        ("zariman", r"Holdfasts|Zariman|Cavalero|Chrysalith"),
        (
            "duviri",
            r"Duviri|Teshin's Cave|Dormizone|Acrithis|Kullervo",
        ),
        ("deimos", r"Necralisk|Cambion|\bEntrati\b|Necraloid"),
        (
            "fortuna",
            r"Fortuna|Orb Vallis|Solaris United|Ventkids|Vox Solaris|Deepmines|Rude Zuud|Legs\b",
        ),
        (
            "cetus",
            r"\bCetus\b|Ostrons?\b|The Quills|Plains of Eidolon",
        ),
        ("railjack", r"Proxima|Railjack"),
        ("dojo", r"(?i)\bdojo\b"),
        ("market", r"(?i)\b(from|in|on) the (in-game )?market\b"),
        ("bundled", r"automatically acquired"),
        ("junction", r"\bJunction\b"),
        ("baro", r"Baro Ki"),
        ("lich", r"Kuva Lich"),
        ("sister", r"\bSisters?\b"),
        (
            "syndicate",
            r"Syndicate|Steel Meridian|Arbiters of Hexis|Cephalon Suda|Perrin Sequence|Red Veil|New Loka",
        ),
        ("kahl", r"Kahl"),
        ("nightwave", r"Nightwave"),
        ("simaris", r"Simaris"),
        ("tribute", r"Daily Tribute|daily login"),
        ("quest", r"(?i)\bquest\b"),
        (
            "event",
            r"Operation|[Aa]nniversar|limited-time|\bevents?\b|[Ii]nvasion",
        ),
        ("unavailable", r"No current acquisition|Founder"),
    ]
    .map(|(r, re)| (r, Regex::new(re).unwrap()))
    .into()
});
/// Pré-requisitos citam outras facções, mas não dizem de onde o item vem.
static REQUIREMENT: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(Access|Additionally) requires[^.]*\.?").unwrap());

fn match_text(text: &str) -> BTreeSet<&'static str> {
    // quest, não o sindicato
    let text = REQUIREMENT
        .replace_all(text, "")
        .replace("The Hex Quest", "quest")
        // sala do dojo, não o sindicato
        .replace("Ventkids' Bash Lab", "Bash Lab");
    let mut found: BTreeSet<&'static str> = TEXT_RULES
        .iter()
        .filter(|(_, re)| re.is_match(&text))
        .map(|(r, _)| *r)
        .collect();
    // Cetus e Fortuna aparecem como lugar onde o evento vende
    if text.contains("Operation:") && found.contains("event") {
        found.retain(|r| !matches!(*r, "cetus" | "fortuna" | "deimos"));
    }
    if found.contains("unavailable") {
        return BTreeSet::from(["unavailable"]);
    }
    found
}

/// Regiões de um texto de aquisição. O primeiro parágrafo diz de onde o item vem; os
/// outros (troca no dojo, notas) só servem se ele não disser nada.
pub fn from_text(paragraphs: &[String]) -> BTreeSet<&'static str> {
    let first = paragraphs.first().map(|p| match_text(p));
    match first {
        Some(found) if !found.is_empty() => found,
        _ => match_text(&paragraphs.join("\n")),
    }
}

/// Quem vende as peças modulares, pelo caminho da DE (a wiki não tem o texto delas).
fn from_path(unique_name: &str) -> Option<&'static str> {
    const PATHS: [(&str, &str); 10] = [
        ("/Weapons/Ostron/Melee/ModularMelee0", "cetus"), // Hok
        ("/Weapons/Sentients/OperatorAmplifiers/", "cetus"), // The Quills
        ("/Weapons/Corpus/OperatorAmplifiers/", "fortuna"), // Vox Solaris
        ("/Weapons/SolarisUnited/", "fortuna"),           // Rude Zuud
        ("/MoaPets/", "fortuna"),                         // Legs
        ("/InfKitGun/", "deimos"),                        // Father
        ("/ZanukaPets/", "sister"),                       // peças caem das Irmãs de Parvos
        ("/Khora/", "bundled"),                           // Venari
        ("/Brysko/Hound/", "bundled"),                    // Laika
        ("/RailJack/DefaultHarness", "quest"),            // Plexus: The Archwing
    ];
    PATHS
        .iter()
        .find(|(part, _)| unique_name.contains(part))
        .map(|(_, r)| *r)
}

/// Regiões de um item: pelos drops e, sem nenhum, pelo texto da wiki.
pub fn classify<'a>(
    unique_name: &str,
    drops: impl IntoIterator<Item = (&'a str, &'a str)>,
    paragraphs: &[String],
) -> BTreeSet<&'static str> {
    let mut found: BTreeSet<&'static str> = drops
        .into_iter()
        .map(|(s, src)| from_drop(s, src))
        .collect();
    if found.is_empty() {
        found = from_text(paragraphs);
    }
    found.extend(from_path(unique_name));
    if found.iter().any(|r| !GENERIC.contains(r)) {
        found.retain(|r| !GENERIC.contains(r));
    }
    if found.is_empty() {
        found.insert(OTHER);
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    fn drops(rows: &[(&str, &str)]) -> Vec<&'static str> {
        classify("", rows.iter().copied(), &[])
            .into_iter()
            .collect()
    }
    fn text(paragraphs: &[&str]) -> Vec<&'static str> {
        let p: Vec<String> = paragraphs.iter().map(|p| p.to_string()).collect();
        classify("", [], &p).into_iter().collect()
    }

    #[test]
    fn regiao_pela_tabela_de_drops() {
        assert_eq!(
            drops(&[("tauRewards", "Level 55 - 60 Tau Fornax Docks Bounty")]),
            ["tau"]
        );
        assert_eq!(
            drops(&[
                ("hexRewards", "Level 85 - 90 WF1999 Bounty"),
                ("missionRewards", "Höllvania/Solstice Square (Defense)"),
            ]),
            ["hollvania"]
        );
        assert_eq!(
            drops(&[("missionRewards", "Deimos/Armatus (Disruption)")]),
            ["sanctum"]
        );
        assert_eq!(
            drops(&[("missionRewards", "Deimos/Terrorem (Survival)")]),
            ["deimos"]
        );
        assert_eq!(drops(&[("relicRewards", "Axi V1 Relic")]), ["relics"]);
        assert_eq!(
            drops(&[(
                "missionRewards",
                "Saturn/(Variant) Team Annihilation (Conclave)"
            )]),
            ["special"]
        );
        assert_eq!(drops(&[("modByAvatar", "Exploiter Orb")]), ["fortuna"]);
        assert_eq!(
            drops(&[("transientRewards", "Void Storm (Earth)")]),
            ["railjack"]
        );
    }

    #[test]
    fn fonte_generica_so_vale_sozinha() {
        assert_eq!(drops(&[("blueprintByAvatar", "Stalker")]), ["enemies"]);
        assert_eq!(
            drops(&[
                ("blueprintByAvatar", "Captain Vor"),
                ("missionRewards", "Event: Mars/X (Defense)"),
                ("missionRewards", "Earth/Mantle (Capture)"),
            ]),
            ["earth"]
        );
    }

    #[test]
    fn regiao_pelo_texto_da_wiki() {
        assert_eq!(
            text(&["The Pupacyst's blueprint can be researched from the Bio Lab in the dojo."]),
            ["dojo"]
        );
        assert_eq!(
            text(&["Coda Pox is purchased from Eleanor of The Hex in the Höllvania Central Mall."]),
            ["hollvania"]
        );
        // o segundo parágrafo fala da troca no dojo
        assert_eq!(
            text(&[
                "Kuva Karak is obtained by vanquishing a Kuva Lich.",
                "The trade is performed inside a Clan Dojo."
            ]),
            ["lich"]
        );
        // primeiro parágrafo sem pista
        assert_eq!(
            text(&[
                "Volt is one of the three starter Warframes.",
                "Researched in the dojo."
            ]),
            ["dojo"]
        );
        assert_eq!(text(&[]), [OTHER]);
    }

    #[test]
    fn pecas_modulares_e_o_que_vem_junto() {
        let prism =
            "/Lotus/Weapons/Sentients/OperatorAmplifiers/Set1/Barrel/SentAmpSet1BarrelPartA";
        assert_eq!(classify(prism, [], &[]), BTreeSet::from(["cetus"]));
        assert_eq!(
            text(&["The Artax is automatically acquired upon obtaining Taxon."]),
            ["bundled"]
        );
        assert_eq!(
            text(&["Researched inside the Ventkids' Bash Lab within the Clan Dojo."]),
            ["dojo"]
        );
    }

    #[test]
    fn pre_requisito_nao_e_origem() {
        assert_eq!(
            text(&[
                "Thalys' blueprint is purchased from Acrithis in the Dormizone. Access requires completion of The Hex Quest."
            ]),
            ["duviri"]
        );
        assert_eq!(
            text(&[
                "Trumna is acquired by reaching Rank 3 with the Entrati. Additionally requires Rank 3 with the Ostrons."
            ]),
            ["deimos"]
        );
        assert_eq!(
            text(&["No current acquisition method. Sold during Operation: Taubound."]),
            ["unavailable"]
        );
    }
}

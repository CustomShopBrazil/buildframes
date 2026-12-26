//! Normaliza `ExportWarframes` e `ExportWeapons` da DE em "itens" montáveis.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

pub const KIND_WARFRAME: &str = "warframe";
pub const KIND_WEAPON: &str = "weapon";
pub const KIND_COMPANION: &str = "companion";

/// Ordem dos tipos de dano no `damagePerShot` da DE.
const DAMAGE_TYPES: [&str; 20] = [
    "impact",
    "puncture",
    "slash",
    "heat",
    "cold",
    "electricity",
    "toxin",
    "blast",
    "radiation",
    "gas",
    "magnetic",
    "viral",
    "corrosive",
    "void",
    "tau",
    "cinematic",
    "shield_drain",
    "health_drain",
    "energy_drain",
    "true",
];

/// Prefixos/sufixos de variantes: `Kuva Hek` e `Hek Prime` herdam a classe do `Hek`.
const VARIANT_WORDS: [&str; 18] = [
    "Prime",
    "Vandal",
    "Wraith",
    "Kuva",
    "Tenet",
    "Prisma",
    "Coda",
    "Sancti",
    "Vaykor",
    "Dex",
    "Telos",
    "Synoid",
    "Secura",
    "Rakta",
    "Mutalist",
    "Carmine",
    "Proboscis",
    "MK1-",
];

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawAbility {
    pub ability_unique_name: String,
    pub ability_name: String,
    #[serde(default)]
    pub description: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawWarframe {
    pub unique_name: String,
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub passive_description: Option<String>,
    #[serde(default)]
    pub health: f64,
    #[serde(default)]
    pub shield: f64,
    #[serde(default)]
    pub armor: f64,
    #[serde(default)]
    pub power: f64,
    #[serde(default)]
    pub sprint_speed: f64,
    #[serde(default)]
    pub mastery_req: i32,
    #[serde(default)]
    pub codex_secret: bool,
    #[serde(default)]
    pub product_category: String,
    #[serde(default)]
    pub abilities: Vec<RawAbility>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawWeapon {
    pub unique_name: String,
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub product_category: String,
    pub slot: Option<i32>,
    #[serde(default)]
    pub mastery_req: i32,
    #[serde(default)]
    pub codex_secret: bool,
    #[serde(default)]
    pub total_damage: f64,
    #[serde(default)]
    pub damage_per_shot: Vec<f64>,
    #[serde(default)]
    pub critical_chance: f64,
    #[serde(default)]
    pub critical_multiplier: f64,
    #[serde(default)]
    pub proc_chance: f64,
    #[serde(default)]
    pub fire_rate: f64,
    pub multishot: Option<f64>,
    pub magazine_size: Option<f64>,
    pub reload_time: Option<f64>,
    pub accuracy: Option<f64>,
    pub omega_attenuation: Option<f64>,
    pub trigger: Option<String>,
    pub noise: Option<String>,
    pub range: Option<f64>,
    pub combo_duration: Option<f64>,
    pub follow_through: Option<f64>,
    pub blocking_angle: Option<f64>,
    pub heavy_attack_damage: Option<f64>,
    pub slide_attack: Option<f64>,
    pub slam_attack: Option<f64>,
    pub wind_up: Option<f64>,
    pub max_level_cap: Option<i32>,
}

/// Habilidade de um Warframe.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Ability {
    pub unique_name: String,
    pub name: String,
    pub description: String,
}

/// Warframe ou arma, normalizado.
#[derive(Debug, Clone, Serialize)]
pub struct Item {
    pub unique_name: String,
    /// `warframe`, `weapon` ou `companion`.
    pub kind: &'static str,
    /// warframe, primary, secondary, melee, archwing, necramech, archgun, archmelee,
    /// companion (armas robóticas), sentinel, moa, hound, beast, plexus, zaw, kitgun, amp,
    /// kdrive, other.
    pub category: String,
    pub name: String,
    pub description: Option<String>,
    pub passive: Option<String>,
    pub mastery_req: i32,
    /// XP de maestria no rank máximo; `None` = não dá maestria.
    pub mastery_xp: Option<i32>,
    /// Dá para montar build (exclui peças de armas modulares, itens especiais etc.).
    pub buildable: bool,
    pub codex_secret: bool,
    /// Atributos base, em snake_case (ver [`warframe_stats`] / [`weapon_stats`]).
    pub stats: Value,
    pub abilities: Vec<Ability>,
}

/// Limpa tags da DE no nome (`<ARCHWING> Amesha` → `Amesha`).
pub(crate) fn clean_name(name: &str) -> String {
    let mut out = name.to_string();
    while let (Some(a), Some(b)) = (out.find('<'), out.find('>')) {
        if b < a {
            break;
        }
        out.replace_range(a..=b, "");
    }
    out.trim().to_string()
}

fn round(v: f64) -> f64 {
    (v * 10_000.0).round() / 10_000.0
}

pub fn warframe_item(raw: &RawWarframe) -> Item {
    let category = match raw.product_category.as_str() {
        "Suits" => "warframe",
        "SpaceSuits" => "archwing",
        "MechSuits" => "necramech",
        _ => "other",
    };
    Item {
        unique_name: raw.unique_name.clone(),
        kind: KIND_WARFRAME,
        category: category.into(),
        name: clean_name(&raw.name),
        description: raw.description.clone(),
        passive: raw.passive_description.clone(),
        mastery_req: raw.mastery_req,
        // 200 por rank; o Necramech vai até o 40
        mastery_xp: match category {
            "warframe" | "archwing" => Some(6000),
            "necramech" => Some(8000),
            _ => None,
        },
        buildable: category == "warframe",
        codex_secret: raw.codex_secret,
        stats: json!({
            "health": raw.health,
            "shield_capacity": raw.shield,
            "armor": raw.armor,
            "energy_max": raw.power,
            "sprint_speed": round(raw.sprint_speed),
        }),
        abilities: raw
            .abilities
            .iter()
            .map(|a| Ability {
                unique_name: a.ability_unique_name.clone(),
                name: clean_name(&a.ability_name),
                description: a.description.clone(),
            })
            .collect(),
    }
}

/// Peça de equipamento modular que conta para a maestria: a categoria e o XP por rank.
/// As outras peças (cabos, travas, motores...) não contam.
fn modular_part(path: &str) -> Option<(&'static str, i32)> {
    let has = |s: &str| path.contains(s);
    if has("/PvPVariant") {
        None
    } else if has("/ModularMelee") && has("/Tip") {
        Some(("zaw", 100))
    } else if (has("/InfKitGun/") || has("/SUModular")) && has("/Barrel") {
        Some(("kitgun", 100))
    } else if has("/OperatorAmplifiers/") && has("Barrel") {
        Some(("amp", 100))
    } else if has("/MoaPetHead") {
        Some(("moa", 200))
    } else if has("/ZanukaPetPartHead") {
        Some(("hound", 200))
    } else if has("/HoverboardParts/") && path.ends_with("Deck") {
        Some(("kdrive", 200))
    } else {
        None
    }
}

/// XP de maestria por rank (as armas exaltadas, `SpecialItems`, não dão).
fn weapon_mastery(raw: &RawWeapon, buildable: bool) -> Option<i32> {
    let counts = buildable
        || matches!(
            raw.product_category.as_str(),
            "SpaceGuns" | "SpaceMelee" | "SentinelWeapons" | "OperatorAmps"
        )
        || raw.unique_name.ends_with("/TnGrimoire");
    counts.then_some(100)
}

fn weapon_category(raw: &RawWeapon) -> (&'static str, bool) {
    match raw.product_category.as_str() {
        "LongGuns" => ("primary", true),
        // pistolas sem dano/slot são peças de kitgun
        "Pistols" => ("secondary", raw.slot == Some(0) && raw.total_damage > 0.0),
        "Melee" => ("melee", raw.total_damage > 0.0),
        "SpaceGuns" => ("archgun", false),
        "SpaceMelee" => ("archmelee", false),
        "SentinelWeapons" => ("companion", false),
        "OperatorAmps" => ("amp", false),
        _ => ("other", false),
    }
}

/// Classe pela própria arma (caminho e multishot); `None` = rifle "por padrão".
fn own_class(raw: &RawWeapon) -> Option<&'static str> {
    let path = raw.unique_name.to_lowercase();
    if path.contains("shotgun") || raw.multishot.unwrap_or(1.0) >= 4.0 {
        Some("shotgun")
    } else if path.contains("bow") {
        Some("bow")
    } else if path.contains("sniper") {
        Some("sniper")
    } else {
        None
    }
}

/// Nome base da variante (`Kuva Hek` → `Hek`, `Vectis Prime` → `Vectis`).
pub fn base_name(name: &str) -> String {
    name.split_whitespace()
        .filter_map(|w| {
            let w = VARIANT_WORDS
                .iter()
                .find_map(|v| w.strip_prefix(v).filter(|_| v.ends_with('-')))
                .unwrap_or(w);
            (!w.is_empty() && !VARIANT_WORDS.contains(&w)).then_some(w)
        })
        .collect::<Vec<_>>()
        .join(" ")
}

/// Classe usada para saber quais mods servem: rifle, shotgun, bow, sniper, pistol, melee.
/// A DE não publica a classe; vem do caminho, do multishot e da arma base da variante.
pub fn weapon_classes(weapons: &[RawWeapon]) -> HashMap<String, &'static str> {
    let by_base: HashMap<String, &'static str> = weapons
        .iter()
        .filter(|w| w.product_category == "LongGuns")
        .filter_map(|w| own_class(w).map(|c| (base_name(&w.name), c)))
        .collect();
    weapons
        .iter()
        .map(|w| {
            let class = match w.product_category.as_str() {
                "LongGuns" => own_class(w)
                    .or_else(|| by_base.get(&base_name(&w.name)).copied())
                    .unwrap_or("rifle"),
                "Pistols" => "pistol",
                "Melee" => "melee",
                _ => "other",
            };
            (w.unique_name.clone(), class)
        })
        .collect()
}

pub fn weapon_item(raw: &RawWeapon, class: &str) -> Item {
    let (category, buildable) = weapon_category(raw);
    let max_rank = raw.max_level_cap.unwrap_or(30);
    let (category, per_rank) = match modular_part(&raw.unique_name) {
        Some((category, xp)) => (category, Some(xp)),
        None => (category, weapon_mastery(raw, buildable)),
    };
    let damage: Map<String, Value> = raw
        .damage_per_shot
        .iter()
        .zip(DAMAGE_TYPES)
        .filter(|(v, _)| **v > 0.0)
        .map(|(v, t)| (t.to_string(), json!(round(*v))))
        .collect();

    let mut stats = Map::new();
    let mut put = |k: &str, v: Option<f64>| {
        if let Some(v) = v {
            stats.insert(k.into(), json!(round(v)));
        }
    };
    put("total_damage", Some(raw.total_damage));
    put("critical_chance", Some(raw.critical_chance));
    put("critical_multiplier", Some(raw.critical_multiplier));
    put("status_chance", Some(raw.proc_chance));
    put("fire_rate", Some(raw.fire_rate));
    put("multishot", raw.multishot);
    put("magazine_size", raw.magazine_size);
    put("reload_time", raw.reload_time);
    put("accuracy", raw.accuracy);
    put("disposition", raw.omega_attenuation);
    put("range", raw.range);
    put("combo_duration", raw.combo_duration);
    put("follow_through", raw.follow_through);
    put("blocking_angle", raw.blocking_angle);
    put("heavy_attack_damage", raw.heavy_attack_damage);
    put("slide_attack", raw.slide_attack);
    put("slam_attack", raw.slam_attack);
    put("wind_up", raw.wind_up);
    stats.insert("damage".into(), Value::Object(damage));
    stats.insert("weapon_class".into(), json!(class));
    stats.insert("max_rank".into(), json!(max_rank));
    if let Some(t) = &raw.trigger {
        stats.insert("trigger".into(), json!(t.to_lowercase()));
    }
    if let Some(n) = &raw.noise {
        stats.insert("noise".into(), json!(n.to_lowercase()));
    }

    Item {
        unique_name: raw.unique_name.clone(),
        kind: KIND_WEAPON,
        category: category.into(),
        name: clean_name(&raw.name),
        description: raw.description.clone(),
        passive: None,
        mastery_req: raw.mastery_req,
        mastery_xp: per_rank.map(|xp| xp * max_rank),
        buildable,
        codex_secret: raw.codex_secret,
        stats: Value::Object(stats),
        abilities: Vec::new(),
    }
}

/// Lê uma lista do export item a item, pulando (com aviso) o que não tiver o formato esperado.
/// Devolve o item tipado junto com o JSON bruto.
pub fn typed<T: serde::de::DeserializeOwned>(raw: &Value, key: &str) -> Vec<(T, Value)> {
    raw.get(key)
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|v| match serde_json::from_value::<T>(v.clone()) {
            Ok(t) => Some((t, v.clone())),
            Err(e) => {
                tracing::warn!(key, error = %e, "item ignorado: formato inesperado");
                None
            }
        })
        .collect()
}

/// `ExportWarframes` → itens.
pub fn warframes(raw: &Value) -> Vec<(Item, Value)> {
    typed::<RawWarframe>(raw, "ExportWarframes")
        .into_iter()
        .map(|(w, v)| (warframe_item(&w), v))
        .collect()
}

/// `ExportWeapons` → itens (armas do Railjack ficam de fora).
pub fn weapons(raw: &Value) -> Vec<(Item, Value)> {
    let list = typed::<RawWeapon>(raw, "ExportWeapons");
    let parsed: Vec<RawWeapon> = list.iter().map(|(w, _)| w.clone()).collect();
    let classes = weapon_classes(&parsed);
    list.into_iter()
        .map(|(w, v)| {
            let class = classes.get(&w.unique_name).copied().unwrap_or("other");
            (weapon_item(&w, class), v)
        })
        .collect()
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawCompanion {
    pub unique_name: String,
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub health: f64,
    #[serde(default)]
    pub shield: f64,
    #[serde(default)]
    pub armor: f64,
    #[serde(default)]
    pub power: f64,
    #[serde(default)]
    pub codex_secret: bool,
    #[serde(default)]
    pub product_category: String,
}

/// O Plexus (mods do Railjack) dá maestria, mas a DE não o publica em nenhum export.
fn plexus() -> Item {
    Item {
        unique_name: "/Lotus/Types/Game/CrewShip/RailJack/DefaultHarness".into(),
        kind: KIND_COMPANION, // o perfil do jogo também o soma nos companheiros
        category: "plexus".into(),
        name: "Plexus".into(),
        description: None,
        passive: None,
        mastery_req: 0,
        mastery_xp: Some(6000),
        buildable: false,
        codex_secret: false,
        stats: json!({}),
        abilities: Vec::new(),
    }
}

/// `ExportSentinels` → sentinelas, kubrows, kavats, predasites e vulpaphylas, mais o Plexus.
pub fn companions(raw: &Value) -> Vec<(Item, Value)> {
    let mut found: Vec<(Item, Value)> = typed::<RawCompanion>(raw, "ExportSentinels")
        .into_iter()
        .map(|(c, v)| {
            // inclui os das warframes: Venari (Khora) e Laika (Brysko)
            let category = match c.product_category.as_str() {
                "Sentinels" => "sentinel",
                _ if c.unique_name.contains("/Hound/") => "hound",
                _ => "beast",
            };
            let item = Item {
                unique_name: c.unique_name,
                kind: KIND_COMPANION,
                category: category.into(),
                name: clean_name(&c.name),
                description: c.description,
                passive: None,
                mastery_req: 0,
                mastery_xp: Some(6000),
                buildable: false,
                codex_secret: c.codex_secret,
                stats: json!({
                    "health": c.health, "shield_capacity": c.shield, "armor": c.armor, "energy_max": c.power,
                }),
                abilities: Vec::new(),
            };
            (item, v)
        })
        .collect();
    if !found.is_empty() {
        found.push((plexus(), json!({})));
    }
    found
}

/// `ExportManifest` → (uniqueName, textureLocation).
pub fn manifest(raw: &Value) -> Vec<(String, String)> {
    raw.get("Manifest")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|v| {
            Some((
                v.get("uniqueName")?.as_str()?.to_string(),
                v.get("textureLocation")?.as_str()?.to_string(),
            ))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn weapon(name: &str, path: &str, cat: &str, multishot: f64) -> RawWeapon {
        serde_json::from_value(json!({
            "uniqueName": path, "name": name, "productCategory": cat, "slot": 1,
            "totalDamage": 10.0, "multishot": multishot,
            "damagePerShot": [1.0, 2.0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
        }))
        .unwrap()
    }

    #[test]
    fn limpa_tags_do_nome() {
        assert_eq!(clean_name("<ARCHWING> Amesha"), "Amesha");
        assert_eq!(clean_name("Volt"), "Volt");
    }

    #[test]
    fn nome_base_das_variantes() {
        assert_eq!(base_name("Kuva Hek"), "Hek");
        assert_eq!(base_name("Vectis Prime"), "Vectis");
        assert_eq!(base_name("MK1-Paris"), "Paris");
        assert_eq!(base_name("Tenet Arca Plasmor"), "Arca Plasmor");
    }

    #[test]
    fn classifica_armas_e_variantes() {
        let ws = vec![
            weapon(
                "Hek",
                "/Lotus/Weapons/Tenno/Shotgun/QuadShotgun",
                "LongGuns",
                7.0,
            ),
            weapon(
                "Vaykor Hek",
                "/Lotus/Weapons/Syndicates/X/LongGuns/SynHek",
                "LongGuns",
                1.0,
            ),
            weapon(
                "Vectis",
                "/Lotus/Weapons/Tenno/Rifle/TennoSniperRifle",
                "LongGuns",
                1.0,
            ),
            weapon(
                "Vectis Prime",
                "/Lotus/Weapons/Tenno/Rifle/VectisPrime",
                "LongGuns",
                1.0,
            ),
            weapon(
                "Paris",
                "/Lotus/Weapons/Tenno/Bows/HuntingBow",
                "LongGuns",
                1.0,
            ),
            weapon(
                "Kohm",
                "/Lotus/Weapons/Grineer/LongGuns/GrnKohm",
                "LongGuns",
                5.0,
            ),
            weapon(
                "Braton",
                "/Lotus/Weapons/Tenno/Rifle/Rifle",
                "LongGuns",
                1.0,
            ),
            weapon(
                "Lex",
                "/Lotus/Weapons/Tenno/Pistol/HeavyPistol",
                "Pistols",
                1.0,
            ),
        ];
        let c = weapon_classes(&ws);
        let class = |p: &str| c[p];
        assert_eq!(class("/Lotus/Weapons/Tenno/Shotgun/QuadShotgun"), "shotgun");
        assert_eq!(
            class("/Lotus/Weapons/Syndicates/X/LongGuns/SynHek"),
            "shotgun"
        );
        assert_eq!(class("/Lotus/Weapons/Tenno/Rifle/VectisPrime"), "sniper");
        assert_eq!(class("/Lotus/Weapons/Tenno/Bows/HuntingBow"), "bow");
        assert_eq!(class("/Lotus/Weapons/Grineer/LongGuns/GrnKohm"), "shotgun");
        assert_eq!(class("/Lotus/Weapons/Tenno/Rifle/Rifle"), "rifle");
        assert_eq!(class("/Lotus/Weapons/Tenno/Pistol/HeavyPistol"), "pistol");
    }

    #[test]
    fn arma_vira_item_com_dano_por_tipo() {
        let w = weapon(
            "Braton",
            "/Lotus/Weapons/Tenno/Rifle/Rifle",
            "LongGuns",
            1.0,
        );
        let item = weapon_item(&w, "rifle");
        assert_eq!(item.category, "primary");
        assert!(item.buildable);
        assert_eq!(
            item.stats["damage"],
            json!({ "impact": 1.0, "puncture": 2.0 })
        );
        assert_eq!(item.stats["weapon_class"], "rifle");
        assert_eq!(item.stats["max_rank"], 30);
    }

    #[test]
    fn so_o_que_conta_para_a_maestria_tem_xp() {
        let xp = |path: &str, cat: &str| {
            let mut w = weapon("X", path, cat, 1.0);
            if cat == "Pistols" {
                (w.slot, w.total_damage) = (None, 0.0); // peça
            }
            let i = weapon_item(&w, "other");
            (i.category, i.mastery_xp)
        };
        let some = |c: &str, n| (c.to_string(), Some(n));
        assert_eq!(xp("/Lotus/Weapons/X", "LongGuns"), some("primary", 3000));
        assert_eq!(xp("/Lotus/Weapons/X", "SpaceGuns"), some("archgun", 3000));
        assert_eq!(xp("/Lotus/Weapons/X", "SpecialItems").1, None);
        let zaw = "/Lotus/Weapons/Ostron/Melee/ModularMelee01";
        assert_eq!(
            xp(&format!("{zaw}/Tip/TipOne"), "Pistols"),
            some("zaw", 3000)
        );
        assert_eq!(
            xp(&format!("{zaw}/Tip/PvPVariantTipOne"), "Pistols").1,
            None
        );
        assert_eq!(xp(&format!("{zaw}/Handle/HandleOne"), "Pistols").1, None);
        let amp = "/Lotus/Weapons/Corpus/OperatorAmplifiers/Set1";
        assert_eq!(
            xp(&format!("{amp}/Barrel/CorpAmpSet1BarrelPartA"), "Pistols"),
            some("amp", 3000)
        );
        assert_eq!(
            xp(&format!("{amp}/Chassis/CorpAmpSet1ChassisPartA"), "Pistols").1,
            None
        );
        let board = "/Lotus/Types/Vehicles/Hoverboard/HoverboardParts/PartComponents/A";
        assert_eq!(
            xp(&format!("{board}/HoverboardCorpusADeck"), "Pistols"),
            some("kdrive", 6000)
        );
        assert_eq!(
            xp(&format!("{board}/HoverboardCorpusAJet"), "Pistols").1,
            None
        );
    }

    #[test]
    fn companheiros() {
        let raw = json!({ "ExportSentinels": [
            { "uniqueName": "/Lotus/Types/Sentinels/X", "name": "Carrier", "productCategory": "Sentinels", "health": 200 },
            { "uniqueName": "/Lotus/Powersuits/Khora/Kavat/K", "name": "Venari", "productCategory": "SpecialItems" },
            { "uniqueName": "/Lotus/Powersuits/Brysko/Hound/B", "name": "Laika", "productCategory": "SpecialItems" }
        ]});
        let found = companions(&raw);
        let categories: Vec<_> = found.iter().map(|(i, _)| i.category.as_str()).collect();
        assert_eq!(categories, ["sentinel", "beast", "hound", "plexus"]);
        assert!(found.iter().all(|(i, _)| i.mastery_xp == Some(6000)));
    }

    #[test]
    fn peca_de_kitgun_nao_e_montavel() {
        let part: RawWeapon = serde_json::from_value(json!({
            "uniqueName": "/Lotus/Weapons/Infested/Pistols/InfKitGun/Barrels/X", "name": "Vermisplicer",
            "productCategory": "Pistols", "totalDamage": 0
        }))
        .unwrap();
        assert!(!weapon_item(&part, "pistol").buildable);
    }

    #[test]
    fn warframe_vira_item_com_habilidades() {
        let raw: RawWarframe = serde_json::from_value(json!({
            "uniqueName": "/Lotus/Powersuits/Volt/Volt", "name": "Volt", "health": 270, "shield": 455,
            "armor": 105, "power": 100, "sprintSpeed": 1.0, "productCategory": "Suits",
            "abilities": [{ "abilityUniqueName": "/A/Shock", "abilityName": "Shock", "description": "Zap" }]
        }))
        .unwrap();
        let item = warframe_item(&raw);
        assert_eq!(item.category, "warframe");
        assert!(item.buildable);
        assert_eq!(item.stats["shield_capacity"], 455.0);
        assert_eq!(item.abilities[0].name, "Shock");
    }

    #[test]
    fn le_o_manifest() {
        let raw = json!({ "Manifest": [{ "uniqueName": "/A", "textureLocation": "/Lotus/I/A.png!00_x" }, { "x": 1 }] });
        assert_eq!(
            manifest(&raw),
            vec![("/A".into(), "/Lotus/I/A.png!00_x".into())]
        );
    }
}

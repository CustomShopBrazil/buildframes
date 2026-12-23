//! Quais mods cabem em cada warframe/arma.
//!
//! A DE publica o tipo do mod (`PRIMARY`, `WARFRAME`...) e um `compatName`
//! (`Rifle`, `Shotgun`, `Volt`...). Combinando com a categoria e a classe da arma
//! (que o data_warframe calcula), chega-se aos mods que entram no item.

use std::collections::HashMap;

use serde_json::Value;

/// Trechos de caminho de mods que não entram em builds normais:
/// versões de iniciante/intermediária (duplicadas), PvP (Conclave) e rivens.
const EXCLUDED_PATHS: [&str; 5] = [
    "/Beginner/",
    "/Intermediate/",
    "/PvPMods/",
    "PvP",
    "/Randomized/",
];

fn s<'a>(v: &'a Value, k: &str) -> &'a str {
    v[k].as_str().unwrap_or_default()
}

/// Nome base de warframes e armas: `Volt Prime` → `Volt`, `Kuva Hek` → `Hek`.
fn base_words(name: &str) -> Vec<&str> {
    const VARIANTS: [&str; 6] = ["Prime", "Umbra", "Vandal", "Wraith", "Kuva", "Tenet"];
    name.split_whitespace()
        .filter(|w| !VARIANTS.contains(w))
        .collect()
}

/// `compatName` genéricos aceitos por classe de arma.
fn generic_compat(category: &str, class: &str) -> &'static [&'static str] {
    match (category, class) {
        ("warframe", _) => &["WARFRAME", "AURA"],
        ("primary", "shotgun") => &["Shotgun", "PRIMARY"],
        ("primary", "sniper") => &["Rifle", "PRIMARY", "Sniper"],
        ("primary", "bow") => &["Rifle", "PRIMARY", "Bow"],
        ("primary", _) => &["Rifle", "PRIMARY", "Assault Rifle"],
        ("secondary", _) => &["Pistol", "SECONDARY"],
        ("melee", _) => &["Melee", "MELEE"],
        _ => &[],
    }
}

fn mod_types(category: &str) -> &'static [&'static str] {
    match category {
        "warframe" => &["WARFRAME", "AURA"],
        "primary" => &["PRIMARY"],
        "secondary" => &["SECONDARY"],
        "melee" => &["MELEE"],
        _ => &[],
    }
}

/// Mods que podem ser equipados no item, sem duplicatas, em ordem de nome.
pub fn compatible<'a>(item: &Value, mods: &'a [Value]) -> Vec<&'a Value> {
    let category = s(item, "category");
    let class = item["stats"]["weapon_class"].as_str().unwrap_or_default();
    let generic = generic_compat(category, class);
    let types = mod_types(category);
    let item_words = base_words(s(item, "name"));

    let fits = |m: &Value| {
        let path = s(m, "unique_name");
        if m["is_riven"].as_bool() == Some(true)
            || m["removed_at"].is_string()
            || EXCLUDED_PATHS.iter().any(|p| path.contains(p))
            || !types.contains(&s(m, "type"))
        {
            return false;
        }
        let compat = s(m, "compat_name");
        // genérico (Rifle, WARFRAME...) ou específico do item (augment do Volt, mod da Sobek...)
        generic.contains(&compat) || {
            let words = base_words(compat);
            !words.is_empty()
                && item_words
                    .windows(words.len())
                    .any(|w| w == words.as_slice())
        }
    };

    // mesmo nome = mesmo mod em versões diferentes; fica a "normal" (caminho sem Expert)
    let mut by_name: HashMap<&str, &Value> = HashMap::new();
    for m in mods.iter().filter(|m| fits(m)) {
        let name = s(m, "name");
        let better = match by_name.get(name) {
            None => true,
            Some(cur) => rank(m) < rank(cur),
        };
        if better {
            by_name.insert(name, m);
        }
    }
    let mut out: Vec<&Value> = by_name.into_values().collect();
    out.sort_by(|a, b| {
        s(a, "name")
            .cmp(s(b, "name"))
            .then(s(a, "unique_name").cmp(s(b, "unique_name")))
    });
    out
}

/// Preferência entre versões do mesmo mod (menor é melhor).
fn rank(m: &Value) -> (bool, bool, i64, usize) {
    let path = s(m, "unique_name");
    (
        path.contains("/Expert/"),
        path.contains("/Nemesis/"),
        -m["fusion_limit"].as_i64().unwrap_or_default(),
        path.len(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn m(name: &str, path: &str, ty: &str, compat: &str) -> Value {
        json!({ "name": name, "unique_name": path, "type": ty, "compat_name": compat, "fusion_limit": 5, "is_riven": false })
    }

    fn names(item: &Value, mods: &[Value]) -> Vec<String> {
        compatible(item, mods)
            .iter()
            .map(|m| s(m, "name").to_string())
            .collect()
    }

    fn mods() -> Vec<Value> {
        vec![
            m(
                "Serration",
                "/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod",
                "PRIMARY",
                "Rifle",
            ),
            m(
                "Serration",
                "/Lotus/Upgrades/Mods/Rifle/Beginner/WeaponDamageAmountModBeginner",
                "PRIMARY",
                "Rifle",
            ),
            m(
                "Point Blank",
                "/Lotus/Upgrades/Mods/Shotgun/WeaponDamageAmountMod",
                "PRIMARY",
                "Shotgun",
            ),
            m(
                "Vital Sense",
                "/Lotus/Upgrades/Mods/Rifle/WeaponCritDamageMod",
                "PRIMARY",
                "Rifle",
            ),
            m(
                "Thunderbolt",
                "/Lotus/Upgrades/Mods/Bow/Thunderbolt",
                "PRIMARY",
                "Bow",
            ),
            m(
                "Vitality",
                "/Lotus/Upgrades/Mods/Warframe/AvatarHealthMaxMod",
                "WARFRAME",
                "WARFRAME",
            ),
            m(
                "Steel Charge",
                "/Lotus/Upgrades/Mods/Aura/PlayerMeleeAura",
                "AURA",
                "AURA",
            ),
            m(
                "Shock Trooper",
                "/Lotus/Powersuits/Volt/ShockAugmentCard",
                "WARFRAME",
                "Volt",
            ),
            m(
                "Firewalker",
                "/Lotus/Powersuits/Ember/FireAugmentCard",
                "WARFRAME",
                "Ember",
            ),
            m(
                "Vitality",
                "/Lotus/Upgrades/Mods/PvPMods/Warframe/X",
                "WARFRAME",
                "WARFRAME",
            ),
            m(
                "Pressure Point",
                "/Lotus/Upgrades/Mods/Melee/WeaponMeleeDamageMod",
                "MELEE",
                "Melee",
            ),
        ]
    }

    #[test]
    fn rifle_recebe_mods_de_rifle_sem_duplicatas() {
        let braton = json!({ "name": "Braton", "category": "primary", "stats": { "weapon_class": "rifle" } });
        assert_eq!(names(&braton, &mods()), ["Serration", "Vital Sense"]);
        let all = mods();
        let serration = compatible(&braton, &all)[0];
        assert_eq!(
            s(serration, "unique_name"),
            "/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod"
        );
    }

    #[test]
    fn shotgun_e_arco_tem_mods_proprios() {
        let hek =
            json!({ "name": "Hek", "category": "primary", "stats": { "weapon_class": "shotgun" } });
        assert_eq!(names(&hek, &mods()), ["Point Blank"]);
        let paris = json!({ "name": "Paris Prime", "category": "primary", "stats": { "weapon_class": "bow" } });
        assert_eq!(
            names(&paris, &mods()),
            ["Serration", "Thunderbolt", "Vital Sense"]
        );
    }

    #[test]
    fn warframe_recebe_aura_e_so_os_proprios_augments() {
        let volt = json!({ "name": "Volt Prime", "category": "warframe", "stats": {} });
        assert_eq!(
            names(&volt, &mods()),
            ["Shock Trooper", "Steel Charge", "Vitality"]
        );
    }

    #[test]
    fn corpo_a_corpo() {
        let skana =
            json!({ "name": "Skana", "category": "melee", "stats": { "weapon_class": "melee" } });
        assert_eq!(names(&skana, &mods()), ["Pressure Point"]);
    }

    #[test]
    fn nome_base() {
        assert_eq!(base_words("Kuva Hek"), ["Hek"]);
        assert_eq!(base_words("Excalibur Umbra"), ["Excalibur"]);
    }
}

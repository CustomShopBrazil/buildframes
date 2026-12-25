//! Quais mods entram na coleção do jogador.
//!
//! O `ExportUpgrades` traz o mesmo mod várias vezes (versão de iniciante, PvP,
//! Nemesis...) e alguns que não se coletam (rivens). Aqui fica um por nome.

use std::collections::HashMap;

use serde_json::Value;

/// Trechos de caminho que ficam de fora: versões de iniciante/intermediária
/// (duplicadas), PvP (Conclave) e rivens.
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

/// Nome em inglês, que identifica o mod: traduções de mods diferentes podem coincidir.
fn name_en(m: &Value) -> &str {
    m["name_en"].as_str().unwrap_or_else(|| s(m, "name"))
}

/// Todos os mods que um jogador pode colecionar, um por nome, em ordem de nome.
pub fn mods(all: &[Value]) -> Vec<&Value> {
    let mut by_name: HashMap<&str, &Value> = HashMap::new();
    for m in all.iter().filter(|m| collectible(m)) {
        let name = name_en(m);
        if by_name.get(name).is_none_or(|cur| rank(m) < rank(cur)) {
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

fn collectible(m: &Value) -> bool {
    let path = s(m, "unique_name");
    m["is_riven"].as_bool() != Some(true)
        && !m["removed_at"].is_string()
        && !s(m, "type").is_empty()
        && !EXCLUDED_PATHS.iter().any(|p| path.contains(p))
}

/// Preferência entre versões do mesmo mod (menor é melhor): a "normal", sem
/// Expert/Nemesis, com mais ranks e o caminho mais curto.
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

    fn m(name: &str, path: &str, ty: &str, fusion: i64) -> Value {
        json!({ "name": name, "unique_name": path, "type": ty, "fusion_limit": fusion, "is_riven": false })
    }

    fn names(all: &[Value]) -> Vec<(String, String)> {
        mods(all)
            .iter()
            .map(|m| (s(m, "name").to_string(), s(m, "unique_name").to_string()))
            .collect()
    }

    #[test]
    fn um_por_nome_preferindo_a_versao_normal() {
        let all = vec![
            m(
                "Serration",
                "/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod",
                "PRIMARY",
                10,
            ),
            m(
                "Serration",
                "/Lotus/Upgrades/Mods/Rifle/Beginner/WeaponDamageAmountModBeginner",
                "PRIMARY",
                10,
            ),
            m(
                "Adaptation",
                "/Lotus/Upgrades/Mods/Nemesis/Adaptation",
                "WARFRAME",
                10,
            ),
            m(
                "Adaptation",
                "/Lotus/Upgrades/Mods/Warframe/Adaptation",
                "WARFRAME",
                10,
            ),
            m(
                "Vitality",
                "/Lotus/Upgrades/Mods/Warframe/Expert/AvatarHealthMaxModExpert",
                "WARFRAME",
                10,
            ),
            m(
                "Vitality",
                "/Lotus/Upgrades/Mods/Warframe/AvatarHealthMaxMod",
                "WARFRAME",
                10,
            ),
        ];
        assert_eq!(
            names(&all),
            [
                (
                    "Adaptation".into(),
                    "/Lotus/Upgrades/Mods/Warframe/Adaptation".into()
                ),
                (
                    "Serration".into(),
                    "/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod".into()
                ),
                (
                    "Vitality".into(),
                    "/Lotus/Upgrades/Mods/Warframe/AvatarHealthMaxMod".into()
                ),
            ]
        );
    }

    #[test]
    fn traducao_igual_nao_junta_mods_diferentes() {
        let mut a = m("Mesmo nome", "/Lotus/Upgrades/Mods/A", "WARFRAME", 3);
        a["name_en"] = json!("Zeta");
        let mut b = m("Mesmo nome", "/Lotus/Upgrades/Mods/B", "WARFRAME", 3);
        b["name_en"] = json!("Afterburner");
        let all = [a, b];
        let list: Vec<&str> = mods(&all).into_iter().map(name_en).collect();
        assert_eq!(list, ["Zeta", "Afterburner"]);
    }

    #[test]
    fn fora_pvp_riven_removidos_e_sem_tipo() {
        let mut riven = m(
            "Rifle Riven Mod",
            "/Lotus/Upgrades/Mods/Randomized/LotusRifleRandomModRare",
            "PRIMARY",
            8,
        );
        riven["is_riven"] = json!(true);
        let mut removed = m("Old", "/Lotus/Upgrades/Mods/Old", "PRIMARY", 5);
        removed["removed_at"] = json!("2026-01-01T00:00:00Z");
        let all = vec![
            m(
                "Steel Charge",
                "/Lotus/Upgrades/Mods/Aura/PlayerMeleeAura",
                "AURA",
                5,
            ),
            m(
                "Vitality",
                "/Lotus/Upgrades/Mods/PvPMods/Warframe/X",
                "WARFRAME",
                5,
            ),
            m("Sem tipo", "/Lotus/Upgrades/Mods/X", "", 5),
            riven,
            removed,
        ];
        let list: Vec<String> = names(&all).into_iter().map(|(n, _)| n).collect();
        assert_eq!(list, ["Steel Charge"]);
    }
}

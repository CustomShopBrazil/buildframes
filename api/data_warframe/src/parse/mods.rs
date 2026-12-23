//! Normaliza os itens de `ExportUpgrades` / `ExportModSet` da DE.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::stats::{Effect, parse_level_stats};

/// Item de `ExportUpgrades` como a DE publica (só os campos que usamos).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawUpgrade {
    pub unique_name: String,
    pub name: String,
    #[serde(default)]
    pub description: Vec<String>,
    #[serde(rename = "type")]
    pub mod_type: Option<String>,
    pub compat_name: Option<String>,
    /// Para augments, o Warframe específico (`/Lotus/Powersuits/Volt/VoltBaseSuit`).
    pub subtype: Option<String>,
    pub polarity: Option<String>,
    pub rarity: Option<String>,
    #[serde(default)]
    pub base_drain: i32,
    #[serde(default)]
    pub fusion_limit: i32,
    /// `true` = mod Exilus.
    #[serde(default)]
    pub is_utility: bool,
    pub mod_set: Option<String>,
    #[serde(default)]
    pub codex_secret: bool,
    #[serde(default)]
    pub level_stats: Vec<RawLevel>,
    #[serde(default)]
    pub upgrade_entries: Vec<Value>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct RawLevel {
    pub stats: Vec<String>,
}

/// Item de `ExportModSet`.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawModSet {
    pub unique_name: String,
    #[serde(default)]
    pub num_upgrades_in_set: i32,
    /// Um texto por quantidade de peças equipadas (1 peça, 2 peças...).
    #[serde(default)]
    pub stats: Vec<String>,
}

/// Mod normalizado, pronto para gravar.
#[derive(Debug, Clone, Serialize)]
pub struct Mod {
    pub unique_name: String,
    pub name: String,
    pub description: Option<String>,
    pub mod_type: Option<String>,
    pub compat_name: Option<String>,
    pub polarity: Option<String>,
    pub polarity_code: Option<String>,
    pub rarity: Option<String>,
    pub base_drain: i32,
    pub fusion_limit: i32,
    pub is_exilus: bool,
    pub is_augment: bool,
    pub augment_for: Option<String>,
    pub is_riven: bool,
    pub mod_set: Option<String>,
    pub codex_secret: bool,
    /// Texto original por rank.
    pub level_stats: Vec<Vec<String>>,
    pub effects: Vec<Effect>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ModSet {
    pub unique_name: String,
    pub num_upgrades: i32,
    pub stats: Vec<String>,
    pub effects: Vec<Effect>,
}

/// Códigos de polaridade da DE → nome usado no jogo.
pub fn polarity_name(code: &str) -> Option<&'static str> {
    Some(match code {
        "AP_ATTACK" => "madurai",
        "AP_DEFENSE" => "vazarin",
        "AP_TACTIC" => "naramon",
        "AP_POWER" => "zenurik",
        "AP_WARD" => "unairu",
        "AP_PRECEPT" => "penjaga",
        "AP_UMBRA" => "umbra",
        "AP_UNIVERSAL" => "universal",
        "AP_ANY" => "any",
        _ => return None,
    })
}

fn joined(lines: &[String]) -> Option<String> {
    let text = lines.join("\n").trim().to_string();
    (!text.is_empty()).then_some(text)
}

impl From<RawUpgrade> for Mod {
    fn from(raw: RawUpgrade) -> Self {
        let level_stats: Vec<Vec<String>> = raw.level_stats.into_iter().map(|l| l.stats).collect();
        let effects = parse_level_stats(&level_stats);
        let augment_for = raw.subtype.filter(|s| s.starts_with("/Lotus/Powersuits/"));
        Mod {
            polarity: raw
                .polarity
                .as_deref()
                .and_then(polarity_name)
                .map(str::to_string),
            polarity_code: raw.polarity,
            rarity: raw.rarity.map(|r| r.to_lowercase()),
            description: joined(&raw.description),
            mod_type: raw.mod_type.filter(|t| t != "---"),
            is_augment: augment_for.is_some(),
            augment_for,
            is_riven: !raw.upgrade_entries.is_empty(),
            unique_name: raw.unique_name,
            name: raw.name,
            compat_name: raw.compat_name,
            base_drain: raw.base_drain,
            fusion_limit: raw.fusion_limit,
            is_exilus: raw.is_utility,
            mod_set: raw.mod_set,
            codex_secret: raw.codex_secret,
            level_stats,
            effects,
        }
    }
}

impl From<RawModSet> for ModSet {
    fn from(raw: RawModSet) -> Self {
        // cada texto corresponde a uma quantidade de peças: tratamos como "ranks"
        let as_ranks: Vec<Vec<String>> = raw.stats.iter().map(|s| vec![s.clone()]).collect();
        ModSet {
            effects: parse_level_stats(&as_ranks),
            unique_name: raw.unique_name,
            num_upgrades: raw.num_upgrades_in_set,
            stats: raw.stats,
        }
    }
}

/// Conteúdo de um arquivo `ExportUpgrades_<locale>.json`.
#[derive(Debug, Deserialize)]
pub struct UpgradesExport {
    #[serde(rename = "ExportUpgrades", default)]
    pub upgrades: Vec<RawUpgrade>,
    #[serde(rename = "ExportModSet", default)]
    pub mod_sets: Vec<RawModSet>,
}

impl UpgradesExport {
    pub fn into_parts(self) -> (Vec<Mod>, Vec<ModSet>) {
        (
            self.upgrades.into_iter().map(Mod::from).collect(),
            self.mod_sets.into_iter().map(ModSet::from).collect(),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::parse::stats::EffectKind;

    fn fixture() -> (Vec<Mod>, Vec<ModSet>) {
        let text = include_str!("../../tests/fixtures/ExportUpgrades_en.json");
        serde_json::from_str::<UpgradesExport>(text)
            .unwrap()
            .into_parts()
    }

    fn by_name<'a>(mods: &'a [Mod], name: &str) -> &'a Mod {
        mods.iter().find(|m| m.name == name).unwrap()
    }

    #[test]
    fn normaliza_serration() {
        let (mods, _) = fixture();
        let m = by_name(&mods, "Serration");
        assert_eq!(m.polarity.as_deref(), Some("madurai"));
        assert_eq!(m.polarity_code.as_deref(), Some("AP_ATTACK"));
        assert_eq!(m.rarity.as_deref(), Some("uncommon"));
        assert_eq!((m.base_drain, m.fusion_limit), (4, 10));
        assert_eq!(m.level_stats.len(), 11);
        assert_eq!(m.effects[0].kind, EffectKind::Stat);
        assert_eq!(m.effects[0].ranks.as_ref().unwrap()[10].value, 165.0);
        assert!(!m.is_augment && !m.is_riven);
    }

    #[test]
    fn riven_e_identificado() {
        let (mods, _) = fixture();
        let riven = by_name(&mods, "Archgun Riven Mod");
        assert!(riven.is_riven);
        assert!(riven.effects.is_empty());
    }

    #[test]
    fn mod_de_set_aponta_para_o_set() {
        let (mods, sets) = fixture();
        let m = by_name(&mods, "Vigilante Vigor");
        assert_eq!(
            m.mod_set.as_deref(),
            Some("/Lotus/Upgrades/Mods/Sets/Vigilante/VigilanteSetMod")
        );
        assert_eq!(m.effects.len(), 2);
        assert_eq!(sets.len(), 1);
        assert_eq!(sets[0].num_upgrades, 6);
        assert_eq!(sets[0].effects[0].values.len(), 6);
    }

    #[test]
    fn polaridades_conhecidas() {
        assert_eq!(polarity_name("AP_DEFENSE"), Some("vazarin"));
        assert_eq!(polarity_name("AP_NOVA"), None);
    }

    #[test]
    fn augment_vem_do_subtype() {
        let raw: RawUpgrade = serde_json::from_value(serde_json::json!({
            "uniqueName": "/Lotus/Powersuits/Volt/ShockAugmentCard",
            "name": "Shock Trooper",
            "subtype": "/Lotus/Powersuits/Volt/VoltBaseSuit",
            "type": "WARFRAME",
            "polarity": "AP_POWER",
            "rarity": "RARE",
            "baseDrain": 6,
            "fusionLimit": 3
        }))
        .unwrap();
        let m = Mod::from(raw);
        assert!(m.is_augment);
        assert_eq!(
            m.augment_for.as_deref(),
            Some("/Lotus/Powersuits/Volt/VoltBaseSuit")
        );
    }
}

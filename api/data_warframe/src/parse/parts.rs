//! Reads which parts build each item (`ExportRecipes`) and their names (`ExportResources`).

use std::collections::{BTreeMap, HashSet};

use serde_json::Value;

use super::items::clean_name;

/// One line of an item's parts list.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Part {
    pub item: String,
    /// The component, or the recipe itself for the blueprint.
    pub part: String,
    pub is_blueprint: bool,
    pub count: i32,
    pub position: i32,
}

/// Components are parts; everything else in a recipe is a resource (Orokin Cell, Forma...).
/// DE has no field for it, but the path tells them apart.
fn is_component(path: &str) -> bool {
    path.starts_with("/Lotus/Types/Recipes/")
        // some weapons are built from other weapons, such as Akbronco
        || path.starts_with("/Lotus/Weapons/")
        // Necramechs and their weapons
        || path.contains("/Resources/Mechs/")
        // Javlok Capacitor: the only component filed among the resources
        || path == "/Lotus/Types/Items/MiscItems/GrnFlameSpearPart"
}

/// The parts of every item built from at least one component. An item with two recipes
/// keeps the one with more components.
pub fn parts(export: &Value) -> Vec<Part> {
    let mut by_item: BTreeMap<&str, Vec<Part>> = BTreeMap::new();
    for recipe in export["ExportRecipes"].as_array().into_iter().flatten() {
        let (Some(item), Some(blueprint)) =
            (recipe["resultType"].as_str(), recipe["uniqueName"].as_str())
        else {
            continue;
        };
        let mut found = vec![Part {
            item: item.into(),
            part: blueprint.into(),
            is_blueprint: true,
            count: 1,
            position: 0,
        }];
        for i in recipe["ingredients"].as_array().into_iter().flatten() {
            let Some(path) = i["ItemType"].as_str().filter(|p| is_component(p)) else {
                continue;
            };
            let count = i["ItemCount"].as_i64().unwrap_or(1) as i32;
            // dual weapons list the same pistol twice
            if let Some(same) = found.iter_mut().find(|p| p.part == path) {
                same.count += count;
                continue;
            }
            found.push(Part {
                item: item.into(),
                part: path.into(),
                is_blueprint: false,
                count,
                position: found.len() as i32,
            });
        }
        let kept = by_item.get(item).map_or(1, Vec::len);
        if found.len() > kept {
            by_item.insert(item, found);
        }
    }
    by_item.into_values().flatten().collect()
}

/// `(unique_name, name)` of each component in `ExportResources`.
pub fn names(export: &Value) -> Vec<(String, String)> {
    let mut seen = HashSet::new();
    export["ExportResources"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|r| {
            let path = r["uniqueName"].as_str().filter(|p| is_component(p))?;
            let name = clean_name(r["name"].as_str()?);
            (!name.is_empty() && seen.insert(path)).then(|| (path.to_string(), name))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn recipe(blueprint: &str, item: &str, ingredients: &[(&str, i32)]) -> Value {
        let ingredients: Vec<Value> = ingredients
            .iter()
            .map(|(t, n)| json!({ "ItemType": t, "ItemCount": n }))
            .collect();
        json!({ "uniqueName": blueprint, "resultType": item, "ingredients": ingredients })
    }

    fn summary(recipes: Vec<Value>) -> Vec<(String, i32, bool)> {
        parts(&json!({ "ExportRecipes": recipes }))
            .into_iter()
            .map(|p| (p.part, p.count, p.is_blueprint))
            .collect()
    }

    #[test]
    fn keeps_blueprint_and_components_without_resources() {
        let chassis = "/Lotus/Types/Recipes/WarframeRecipes/VoltChassisComponent";
        let found = summary(vec![recipe(
            "/B",
            "/Volt",
            &[(chassis, 1), ("/Lotus/Types/Items/MiscItems/OrokinCell", 1)],
        )]);
        assert_eq!(found, [("/B".into(), 1, true), (chassis.into(), 1, false)]);
    }

    #[test]
    fn only_resources_means_no_parts() {
        let salvage = ("/Lotus/Types/Items/MiscItems/Salvage", 750);
        assert!(summary(vec![recipe("/B", "/Skana", &[salvage])]).is_empty());
    }

    #[test]
    fn repeated_weapon_adds_up() {
        let bronco = "/Lotus/Weapons/Tenno/Pistol/HandShotGun";
        let found = summary(vec![recipe("/B", "/Ak", &[(bronco, 1), (bronco, 1)])]);
        assert_eq!(found, [("/B".into(), 1, true), (bronco.into(), 2, false)]);
    }

    #[test]
    fn two_recipes_keep_the_one_with_components() {
        let barrel = "/Lotus/Types/Recipes/Weapons/WeaponParts/BrakkBarrel";
        let clan = recipe("/Clan", "/Brakk", &[("/Lotus/Types/Items/Research/X", 1)]);
        let parts = recipe("/Parts", "/Brakk", &[(barrel, 1)]);
        let expected = [("/Parts".to_string(), 1, true), (barrel.into(), 1, false)];
        assert_eq!(summary(vec![clan.clone(), parts.clone()]), expected);
        assert_eq!(summary(vec![parts, clan]), expected);
    }
}

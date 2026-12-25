//! Em que update cada item saiu, pelos módulos de dados da WARFRAME Wiki oficial.
//!
//! A wiki guarda os dados em tabelas Lua (`Module:Weapons/data/primary`...), com o
//! `InternalName` igual ao `uniqueName` da DE e o `Introduced` com a versão. Aqui há
//! só um leitor de tabelas literais: nenhum código Lua é executado.

use std::collections::HashMap;

/// Páginas com os itens.
pub const ITEM_MODULES: [&str; 8] = [
    "Module:Warframes/data",
    "Module:Companions/data",
    "Module:Weapons/data/primary",
    "Module:Weapons/data/secondary",
    "Module:Weapons/data/melee",
    "Module:Weapons/data/archwing",
    "Module:Weapons/data/companion",
    "Module:Weapons/data/modular",
];
/// Página com as missões do mapa.
pub const MISSION_MODULE: &str = "Module:Missions/data";
/// Página com as versões do jogo.
pub const VERSION_MODULE: &str = "Module:Version/data";
/// Aumente ao mudar a leitura: os módulos são relidos mesmo sem revisão nova.
pub const READER_VERSION: &str = "2";

/// Uma tabela Lua literal: campos com texto/número e a lista sem chave.
#[derive(Debug, Default, Clone, PartialEq)]
pub struct Table {
    pub fields: HashMap<String, String>,
    pub list: Vec<String>,
    /// Listas dos campos que são tabelas (ex.: `Aliases = { "38", "38.0" }`).
    pub lists: HashMap<String, Vec<String>>,
}

impl Table {
    fn get(&self, key: &str) -> Option<&str> {
        self.fields.get(key).map(String::as_str)
    }
}

#[derive(Debug, PartialEq)]
enum Token {
    Open,
    Close,
    Equals,
    Separator,
    Text(String),
}

fn tokens(src: &str) -> Vec<Token> {
    let mut out = Vec::new();
    let mut it = src.chars().peekable();
    while let Some(c) = it.next() {
        match c {
            '-' if it.peek() == Some(&'-') => {
                it.next();
                let mut comment = String::new();
                while let Some(c) = it.next_if(|c| *c != '\n') {
                    comment.push(c);
                }
                // comentário longo: --[[ ... ]]
                if comment.starts_with("[[") && !comment.contains("]]") {
                    let mut last = ' ';
                    for c in it.by_ref() {
                        if c == ']' && last == ']' {
                            break;
                        }
                        last = c;
                    }
                }
            }
            '"' | '\'' => {
                let mut text = String::new();
                while let Some(n) = it.next() {
                    if n == '\\' {
                        text.extend(it.next());
                    } else if n == c {
                        break;
                    } else {
                        text.push(n);
                    }
                }
                out.push(Token::Text(text));
            }
            '{' => out.push(Token::Open),
            '}' => out.push(Token::Close),
            '=' => out.push(Token::Equals),
            ',' | ';' => out.push(Token::Separator),
            c if c.is_alphanumeric() || matches!(c, '_' | '-' | '.') => {
                let mut text = String::from(c);
                while let Some(n) =
                    it.next_if(|n| n.is_alphanumeric() || matches!(n, '_' | '-' | '.'))
                {
                    text.push(n);
                }
                out.push(Token::Text(text));
            }
            _ => {}
        }
    }
    out
}

/// Todas as tabelas do módulo, inclusive as aninhadas.
pub fn tables(src: &str) -> Vec<Table> {
    let mut done = Vec::new();
    // (chave da tabela no pai, tabela)
    let mut stack: Vec<(Option<String>, Table)> = Vec::new();
    let mut pending: Option<String> = None;
    let mut key: Option<String> = None;
    for token in tokens(src) {
        match token {
            Token::Equals => key = pending.take(),
            Token::Text(t) => {
                if let (Some(k), Some((_, table))) = (key.take(), stack.last_mut()) {
                    table.fields.insert(k, t);
                } else {
                    pending = Some(t);
                }
            }
            Token::Separator => {
                if let (Some(v), Some((_, table))) = (pending.take(), stack.last_mut()) {
                    table.list.push(v);
                }
                key = None;
            }
            Token::Open => {
                pending = None;
                stack.push((key.take(), Table::default()));
            }
            Token::Close => {
                if let Some((name, mut table)) = stack.pop() {
                    table.list.extend(pending.take());
                    if let (Some(name), Some((_, parent))) = (name, stack.last_mut()) {
                        parent.lists.insert(name, table.list.clone());
                    }
                    done.push(table);
                }
                key = None;
            }
        }
    }
    done
}

/// Item da wiki com a versão em que saiu.
#[derive(Debug, Clone, PartialEq)]
pub struct Release {
    pub unique_name: String,
    pub name: String,
    pub introduced: String,
}

/// Itens de um módulo de dados (tabelas com `Name` e `Introduced`; as peças não têm versão).
pub fn releases(src: &str) -> Vec<Release> {
    tables(src)
        .iter()
        .filter_map(|t| {
            Some(Release {
                unique_name: t.get("InternalName").unwrap_or_default().to_string(),
                name: t.get("Name")?.to_string(),
                introduced: t.get("Introduced")?.to_string(),
            })
        })
        .collect()
}

/// Missão ou Junção do mapa que dá XP de maestria.
#[derive(Debug, Clone, PartialEq)]
pub struct Node {
    pub id: String,
    pub name: String,
    pub planet: String,
    pub mission_type: String,
    pub mastery_xp: i32,
    pub min_level: i32,
    pub max_level: i32,
}

/// Missões do módulo que dão maestria. As outras (Dark Sectors, Lua, Void...) ficam fora.
pub fn nodes(src: &str) -> Vec<Node> {
    let number = |t: &Table, key: &str| t.get(key).and_then(|v| v.parse().ok());
    tables(src)
        .iter()
        .filter_map(|t| {
            Some(Node {
                id: t.get("InternalName")?.to_string(),
                name: t.get("Name")?.to_string(),
                planet: t.get("Planet")?.to_string(),
                mission_type: t.get("Type")?.to_string(),
                mastery_xp: number(t, "MasteryExp").filter(|xp| *xp > 0)?,
                min_level: number(t, "MinLevel").unwrap_or_default(),
                max_level: number(t, "MaxLevel").unwrap_or_default(),
            })
        })
        .collect()
}

/// Update do jogo que agrupa os itens.
#[derive(Debug, Clone, PartialEq)]
pub struct Update {
    pub id: String,
    /// Nome próprio (`Warframe: 1999`) ou `Update 33`.
    pub name: String,
    /// Número principal (`38`).
    pub number: String,
    pub released: String,
}

/// Versões do jogo, para achar o update de cada item.
#[derive(Debug, Default)]
pub struct Versions {
    /// apelido (`38`, `38.0`, `Warframe: 1999`) → posição em `updates`.
    by_alias: HashMap<String, usize>,
    updates: Vec<Update>,
}

/// `U38.5`/`H38.0.10` → `38`.
fn major(short: &str) -> &str {
    let digits = short.trim_start_matches(|c: char| c.is_ascii_alphabetic());
    digits.split('.').next().unwrap_or_default()
}

/// Nome próprio do update entre os apelidos: não é número, `Update 38` nem sigla (`PoE`).
fn proper_name(aliases: &[String]) -> Option<&str> {
    let name = aliases.iter().find(|a| {
        !a.starts_with("Update ")
            && !a.starts_with(|c: char| c.is_ascii_digit())
            && a.chars().count() > 4
    })?;
    Some(name)
}

/// `The Silver Grove 2.0` → `The Silver Grove`.
fn without_part(name: &str) -> &str {
    name.trim_end_matches(|c: char| c.is_ascii_digit() || c == '.')
        .trim_end()
}

impl Versions {
    /// Agrupa cada versão no último update com nome do mesmo número (38.5 → "Warframe:
    /// 1999"; 31.7 → "Angels of the Zariman") ou, sem nome, em "Update 33".
    pub fn parse(src: &str) -> Self {
        let mut out = Self::default();
        // número do update → posição do último com nome (ou o próprio "Update 33")
        let mut latest: HashMap<String, usize> = HashMap::new();
        // o arquivo está em ordem de lançamento
        for t in tables(src) {
            let (Some(name), Some(short), Some(released)) =
                (t.get("Name"), t.get("ShortName"), t.get("Date"))
            else {
                continue;
            };
            if name == "TBA" {
                continue;
            }
            let aliases = t.lists.get("Aliases").cloned().unwrap_or_default();
            let group = major(short).to_string();
            // "Update 7.x Weapon Balance" é só um ajuste do 7
            let named = (name.starts_with("Update") && !name.contains(".x"))
                .then(|| proper_name(&aliases))
                .flatten();
            let same = named.and_then(|n| {
                out.updates
                    .iter()
                    .position(|u| u.name == n || u.name == without_part(n))
            });
            let index = match (named, latest.get(&group)) {
                (Some(_), _) if same.is_some() => same.unwrap_or_default(),
                (None, Some(i)) => *i,
                _ => {
                    out.updates.push(Update {
                        id: aliases.first().cloned().unwrap_or_else(|| name.into()),
                        name: match (named, &*group) {
                            (Some(n), _) => n.to_string(),
                            (None, "0") => "Closed Beta".into(),
                            (None, g) => format!("Update {g}"),
                        },
                        number: group.clone(),
                        released: released.to_string(),
                    });
                    out.updates.len() - 1
                }
            };
            latest.insert(group, index);
            for alias in aliases.into_iter().chain([name.to_string()]) {
                out.by_alias.entry(alias).or_insert(index);
            }
        }
        out
    }

    pub fn updates(&self) -> &[Update] {
        &self.updates
    }

    /// Update de um `Introduced` da wiki.
    pub fn find(&self, introduced: &str) -> Option<&Update> {
        let mut version = introduced.trim();
        loop {
            if let Some(i) = self.by_alias.get(version) {
                return self.updates.get(*i);
            }
            // hotfix que a lista não tem: sobe para a versão de cima (22.16.4 → 22.16)
            version = version.rsplit_once('.')?.0;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const WEAPONS: &str = r#"-- comentário com { chave
--[[ bloco
{ InternalName = "/Nao", Introduced = "1" } ]]
return {
	["AX-52"] = {
		Attacks = { { AttackName = "Normal \"x\"", Damage = { Puncture = 40 } } },
		InternalName = "/Lotus/Weapons/Lasria/AK47/TC2024AK47Weapon",
		Introduced = "36.0.5",
		Name = "AX-52",
		Traits = {  },
	},
	SemId = { Introduced = "35", Name = "Mandonel" },
	Ambassador = {
		Components = { { InternalName = "/Lotus/Peca", Name = "Blueprint" } },
		InternalName = "/Lotus/Ambassador", Introduced = "29.10", Name = 'Ambassador' }
}"#;

    const VERSIONS: &str = r#"local Versions = {
	{ Name = "TBA", Aliases = { "TBA", "999" }, ShortName = "U999.0.0", Date = "0000-00-00" },
	{ Name = "Vanilla", Aliases = { "0", "0.0" }, ShortName = "U0", Date = "2012-10-25" },
	{ Name = "Update: Specters of the Rail 0.0", Aliases = { "Specters of the Rail" }, ShortName = "U18.16.0", Date = "2016-07-08" },
	{ Name = "Update: The Silver Grove", Aliases = { "The Silver Grove", "TSG" }, ShortName = "U18.17.0", Date = "2016-08-19" },
	{ Name = "Update: The Silver Grove 2.0", Aliases = { "The Silver Grove 2.0" }, ShortName = "U18.18.0", Date = "2016-09-15" },
	{ Name = "Hotfix: The Silver Grove 2.1", Aliases = { "The Silver Grove 2.1" }, ShortName = "H18.18.1", Date = "2016-09-16" },
	{ Name = "Update 22.0", Aliases = { "Update 22", "22.0", "22", "Plains of Eidolon", "PoE" }, ShortName = "U22.0", Date = "2017-10-12" },
	{ Name = "Update 31.0", Aliases = { "31", "31.0", "The New War" }, ShortName = "U31", Date = "2021-12-15" },
	{ Name = "Update 31.5", Aliases = { "31.5", "Angels of the Zariman" }, ShortName = "U31.5", Date = "2022-04-27" },
	{ Name = "Update 31.7", Aliases = { "31.7" }, ShortName = "U31.7", Date = "2022-07-16" },
	{ Name = "Update 33.0", Aliases = { "33", "33.0" }, ShortName = "U33", Date = "2023-04-26" },
	{ Name = "Hotfix 33.0.1", Aliases = { "33.0.1" }, ShortName = "H33.0.1", Date = "2023-04-27" },
}"#;

    #[test]
    fn le_os_itens_sem_confundir_com_as_pecas() {
        let r = releases(WEAPONS);
        let names: Vec<_> = r.iter().map(|r| (&*r.name, &*r.introduced)).collect();
        assert_eq!(
            names,
            [
                ("AX-52", "36.0.5"),
                ("Mandonel", "35"),
                ("Ambassador", "29.10")
            ]
        );
        assert_eq!(
            r[0].unique_name,
            "/Lotus/Weapons/Lasria/AK47/TC2024AK47Weapon"
        );
    }

    #[test]
    fn so_as_missoes_que_dao_maestria() {
        let src = r#"local MissionData = { ["MissionDetails"] = {
            { Name = "E Prime", Planet = "Earth", Type = "Exterminate", MinLevel = 1, MaxLevel = 3, MasteryExp = 24, InternalName = "SolNode27", NextNodes = { "Mariana" } },
            { Name = "Coba", Planet = "Earth", Type = "Defense", MinLevel = 6, MaxLevel = 16, MasteryExp = 0, InternalName = "ClanNode2" },
            { Name = "Mars Junction", Planet = "Earth", Type = "Solar Rail Junction", MinLevel = 1, MaxLevel = 1, MasteryExp = 1000, InternalName = "EarthToMarsJunction" },
        } }
        for i, obj in ipairs(MissionData["MissionDetails"]) do end"#;
        let found: Vec<_> = nodes(src)
            .into_iter()
            .map(|n| (n.id, n.mastery_xp, n.max_level))
            .collect();
        assert_eq!(
            found,
            [
                ("SolNode27".to_string(), 24, 3),
                ("EarthToMarsJunction".to_string(), 1000, 1)
            ]
        );
    }

    #[test]
    fn agrupa_as_versoes_pelo_update_com_nome() {
        let v = Versions::parse(VERSIONS);
        let name = |i: &str| v.find(i).map(|u| u.name.as_str());
        assert_eq!(name("Vanilla"), Some("Closed Beta"));
        assert_eq!(name("Specters of the Rail"), Some("Specters of the Rail"));
        assert_eq!(name("The Silver Grove 2.0"), Some("The Silver Grove"));
        assert_eq!(name("The Silver Grove 2.1"), Some("The Silver Grove"));
        assert_eq!(name("22"), Some("Plains of Eidolon"));
        assert_eq!(name("31"), Some("The New War"));
        assert_eq!(name("31.5"), Some("Angels of the Zariman"));
        assert_eq!(name("31.7"), Some("Angels of the Zariman"));
        // sem nome próprio não herda o do número anterior
        assert_eq!(name("33.0.1"), Some("Update 33"));
        // hotfix fora da lista
        assert_eq!(name("22.0.9"), Some("Plains of Eidolon"));
        assert_eq!(name("999"), None);
        assert_eq!(v.updates().len(), 7);
    }
}

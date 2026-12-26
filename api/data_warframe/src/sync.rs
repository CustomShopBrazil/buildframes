//! Sincronização: compara hashes do índice da DE e só baixa/processa o que mudou.

use std::{
    collections::{HashMap, HashSet},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use anyhow::Context;
use serde::Serialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::{PgPool, Postgres, Transaction};

use crate::{
    db,
    de::{DeClient, DeError, IndexEntry},
    parse::{
        drops,
        items::{self, KIND_COMPANION, KIND_WARFRAME, KIND_WEAPON},
        mods::{Mod, ModSet, UpgradesExport},
        parts,
        stats::EffectKind,
    },
    wiki::WikiClient,
    wiki_data::{self, Versions},
};

pub const BASE_LOCALE: &str = "en";
const UPGRADES: &str = "ExportUpgrades";
const WARFRAMES: &str = "ExportWarframes";
const WEAPONS: &str = "ExportWeapons";
const COMPANIONS: &str = "ExportSentinels";
/// Which parts build each item. Same content in every language, so only the base one is read.
const RECIPES: &str = "ExportRecipes";
/// Names of those parts.
const RESOURCES: &str = "ExportResources";
const MANIFEST: &str = "ExportManifest";
/// A tabela de drops fica registrada em `export_files` com este nome.
const DROPS: &str = "droptables";
/// A versão da extração da wiki fica registrada em `export_files` com este nome.
const WIKI: &str = "wiki_acquisition";
/// As revisões lidas dos módulos de dados da wiki, também em `export_files`.
const WIKI_DATA: &str = "wiki_data";
/// O `ExportManifest` não tem idioma; fica registrado com este "locale".
const NO_LOCALE: &str = "all";

/// Relê a página da wiki depois desse tempo mesmo sem revisão nova: o texto pode
/// vir de outra página (`{{Transclude}}`), que muda sem mudar a revisão desta.
const WIKI_MAX_AGE: Duration = Duration::from_secs(7 * 86400);

/// Exports por idioma, na ordem em que são processados.
const LOCALIZED: [&str; 6] = [UPGRADES, WARFRAMES, WEAPONS, COMPANIONS, RECIPES, RESOURCES];

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Changed {
    pub export: String,
    pub locale: String,
    pub hash: String,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct Summary {
    pub mods: usize,
    pub warframes: usize,
    pub weapons: usize,
    pub companions: usize,
    pub items_removed: u64,
    pub item_translations: u64,
    pub images: u64,
    /// Rows written to `item_parts` (0 = no change).
    pub item_parts: u64,
    /// Linhas da tabela de drops gravadas (0 = sem mudança).
    pub drops: u64,
    /// Falha ao baixar os drops (não interrompe o resto da sincronização).
    pub drops_error: Option<String>,
    /// Itens com o update de lançamento lido da wiki (0 = sem mudança).
    pub wiki_releases: u64,
    /// Missões do mapa lidas da wiki (0 = sem mudança).
    pub star_chart_nodes: u64,
    pub wiki_data_error: Option<String>,
    /// Pares item–região calculados.
    pub regions: u64,
    /// Itens sem drop catalogado que têm página na wiki, e quantas foram (re)lidas.
    pub wiki_pages: usize,
    pub wiki_fetched: usize,
    /// Falha ao consultar a wiki (não interrompe o resto da sincronização).
    pub wiki_error: Option<String>,
    pub mods_removed: u64,
    pub mod_sets: usize,
    pub translations: u64,
    /// Quantos efeitos viraram stat, triggered ou só texto (cobertura da conversão).
    pub effects_stat: usize,
    pub effects_triggered: usize,
    pub effects_text: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct SyncReport {
    pub run_id: i64,
    pub changed: Vec<Changed>,
    pub summary: Summary,
}

// um valor por sincronização: não compensa alocar
#[allow(clippy::large_enum_variant)]
#[derive(Debug)]
pub enum SyncOutcome {
    Done(SyncReport),
    /// Outra sincronização (nesta ou em outra instância) está rodando.
    AlreadyRunning,
}

pub struct Syncer {
    pool: PgPool,
    client: DeClient,
    locales: Vec<String>,
    drops_url: Option<String>,
    wiki: Option<WikiClient>,
}

impl Syncer {
    /// `locales` sempre inclui `en` (idioma base), processado primeiro.
    pub fn new(pool: PgPool, client: DeClient, locales: &[String]) -> Self {
        let mut all = vec![BASE_LOCALE.to_string()];
        all.extend(
            locales
                .iter()
                .filter(|l| l.as_str() != BASE_LOCALE)
                .cloned(),
        );
        all.dedup();
        Self {
            pool,
            client,
            locales: all,
            drops_url: None,
            wiki: None,
        }
    }

    /// Também sincroniza a tabela de drops oficial a partir desta URL.
    pub fn with_drops(mut self, url: Option<String>) -> Self {
        self.drops_url = url;
        self
    }

    /// Também busca na wiki oficial como conseguir os itens sem drop catalogado.
    pub fn with_wiki(mut self, wiki: Option<WikiClient>) -> Self {
        self.wiki = wiki;
        self
    }

    pub async fn sync(&self) -> anyhow::Result<SyncOutcome> {
        // lock de sessão: precisa ser liberado na mesma conexão
        let mut lock = self.pool.acquire().await?;
        let acquired: bool = sqlx::query_scalar("SELECT pg_try_advisory_lock($1)")
            .bind(db::SYNC_LOCK_KEY)
            .fetch_one(&mut *lock)
            .await?;
        if !acquired {
            return Ok(SyncOutcome::AlreadyRunning);
        }

        let run_id = db::start_run(&self.pool).await?;
        let mut changed = Vec::new();
        let mut summary = Summary::default();
        let result = self.run(&mut changed, &mut summary).await;

        let error = result.as_ref().err().map(|e| format!("{e:#}"));
        db::finish_run(
            &self.pool,
            run_id,
            &json!(changed),
            &json!(summary),
            error.as_deref(),
        )
        .await?;
        sqlx::query("SELECT pg_advisory_unlock($1)")
            .bind(db::SYNC_LOCK_KEY)
            .execute(&mut *lock)
            .await?;

        result?;
        tracing::info!(
            run_id,
            changed = changed.len(),
            ?summary,
            "sincronização concluída"
        );
        Ok(SyncOutcome::Done(SyncReport {
            run_id,
            changed,
            summary,
        }))
    }

    async fn run(&self, changed: &mut Vec<Changed>, summary: &mut Summary) -> anyhow::Result<()> {
        // exports cujo inglês mudou nesta execução: as traduções deles são reaplicadas
        let mut base_changed: HashSet<&str> = HashSet::new();
        for locale in &self.locales {
            let index = self.client.fetch_index(locale).await?;
            let is_base = locale == BASE_LOCALE;
            for export in LOCALIZED {
                if export == RECIPES && !is_base {
                    continue;
                }
                let Some(entry) = index.iter().find(|e| e.export == export).cloned() else {
                    // só os mods são obrigatórios; os demais são pulados com aviso
                    if export == UPGRADES {
                        return Err(DeError::MissingExport(format!("{export}_{locale}")).into());
                    }
                    tracing::warn!(locale, export, "export ausente no índice da DE");
                    continue;
                };
                let previous = db::export_hash(&self.pool, export, locale).await?;
                if previous.as_deref() == Some(entry.hash.as_str())
                    && (is_base || !base_changed.contains(export))
                {
                    tracing::debug!(locale, export, "sem mudança");
                    continue;
                }

                tracing::info!(locale, export, hash = %entry.hash, "baixando");
                let (raw, _): (Value, Value) = self.client.fetch_export(&entry).await?;
                let mut tx = self.pool.begin().await?;
                match export {
                    UPGRADES => {
                        self.apply_upgrades(&mut tx, &raw, is_base, locale, summary)
                            .await?
                    }
                    RECIPES => {
                        summary.item_parts =
                            db::replace_parts(&mut tx, &parts::parts(&raw)).await?;
                    }
                    RESOURCES => {
                        db::replace_part_names(&mut tx, locale, &parts::names(&raw)).await?;
                    }
                    _ => {
                        let (kind, items) = match export {
                            WARFRAMES => (KIND_WARFRAME, items::warframes(&raw)),
                            COMPANIONS => (KIND_COMPANION, items::companions(&raw)),
                            _ => (KIND_WEAPON, items::weapons(&raw)),
                        };
                        if is_base {
                            match kind {
                                KIND_WARFRAME => summary.warframes = items.len(),
                                KIND_COMPANION => summary.companions = items.len(),
                                _ => summary.weapons = items.len(),
                            }
                            summary.items_removed +=
                                db::upsert_items(&mut tx, kind, &items).await?;
                        } else {
                            summary.item_translations +=
                                db::upsert_item_translations(&mut tx, locale, &items).await?;
                        }
                    }
                }
                if is_base {
                    base_changed.insert(export);
                }
                db::save_export(&mut tx, export, locale, &entry.file, &entry.hash, &raw).await?;
                tx.commit().await?;
                changed.push(Changed {
                    export: export.into(),
                    locale: locale.clone(),
                    hash: entry.hash,
                });
            }
            if is_base {
                self.sync_manifest(&index, changed, summary).await?;
            }
        }
        if let Some(url) = &self.drops_url
            && let Err(e) = self.sync_drops(url, changed, summary).await
        {
            // drops são complementares: a DE fora do ar aqui não invalida os exports
            tracing::warn!(error = %format!("{e:#}"), "falha ao sincronizar a tabela de drops");
            summary.drops_error = Some(format!("{e:#}"));
        }
        db::rebuild_vaulted(&self.pool).await?;
        if let Some(wiki) = &self.wiki {
            if let Err(e) = self.sync_wiki_data(wiki, summary).await {
                tracing::warn!(error = %format!("{e:#}"), "falha ao ler os módulos da wiki");
                summary.wiki_data_error = Some(format!("{e:#}"));
            }
            // a leitura das páginas pode levar minutos: já deixa o que os drops dizem
            db::rebuild_regions(&self.pool).await?;
            if let Err(e) = self.sync_wiki(wiki, summary).await {
                tracing::warn!(error = %format!("{e:#}"), "falha ao consultar a wiki");
                summary.wiki_error = Some(format!("{e:#}"));
            }
        }
        summary.regions = db::rebuild_regions(&self.pool).await?;
        Ok(())
    }

    /// Update de lançamento de cada item, pelos módulos de dados da wiki. Só os relê
    /// quando algum tem revisão nova.
    async fn sync_wiki_data(&self, wiki: &WikiClient, summary: &mut Summary) -> anyhow::Result<()> {
        let titles: Vec<String> = [wiki_data::VERSION_MODULE, wiki_data::MISSION_MODULE]
            .iter()
            .chain(&wiki_data::ITEM_MODULES)
            .map(|t| t.to_string())
            .collect();
        let current = wiki.revisions(&titles, false).await?;
        let mut signature = wiki_data::READER_VERSION.to_string();
        for title in &titles {
            let rev = current
                .get(title)
                .with_context(|| format!("a wiki não tem a página {title}"))?;
            signature.push_str(&format!("-{}", rev.revid));
        }
        if db::export_hash(&self.pool, WIKI_DATA, NO_LOCALE)
            .await?
            .as_deref()
            == Some(&*signature)
        {
            return Ok(());
        }
        let mut texts = Vec::new();
        for title in &titles {
            // um por vez: juntos passam do limite de tamanho da resposta
            let page = wiki.revisions(std::slice::from_ref(title), true).await?;
            let text = page.get(title).and_then(|r| r.wikitext.clone());
            texts.push(text.with_context(|| format!("página {title} sem conteúdo"))?);
        }
        let versions = Versions::parse(&texts[0]);
        let releases: Vec<_> = texts[2..]
            .iter()
            .flat_map(|t| wiki_data::releases(t))
            .collect();
        let nodes = wiki_data::nodes(&texts[1]);
        // módulo fora do formato esperado: mantém a versão anterior
        anyhow::ensure!(
            !versions.updates().is_empty() && !releases.is_empty() && !nodes.is_empty(),
            "os módulos da wiki não têm nenhum item ou missão reconhecível"
        );
        let mut tx = self.pool.begin().await?;
        summary.wiki_releases = db::replace_releases(&mut tx, &versions, &releases).await?;
        summary.star_chart_nodes = db::replace_nodes(&mut tx, &nodes).await?;
        let api = format!("{}/api.php", wiki.base());
        db::save_export_hash(&mut tx, WIKI_DATA, NO_LOCALE, &api, &signature).await?;
        tx.commit().await?;
        Ok(())
    }

    /// Cruza os itens sem drop catalogado com a seção de aquisição da wiki.
    /// Só relê as páginas novas, com revisão nova ou lidas há mais de 7 dias.
    async fn sync_wiki(&self, wiki: &WikiClient, summary: &mut Summary) -> anyhow::Result<()> {
        let has_drops: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM drops)")
            .fetch_one(&self.pool)
            .await?;
        if !has_drops {
            // sem a tabela da DE, toda arma pareceria "sem drop"
            return Ok(());
        }
        let missing = db::items_without_drops(&self.pool).await?;
        // a página dos warframes e companheiros só junta as abas: o texto fica em "/Main"
        let main = |name: &str| format!("{name}/Main");
        let titles: Vec<String> = missing
            .iter()
            .flat_map(|(_, name, kind)| {
                let tab = (kind != KIND_WEAPON).then(|| main(name));
                tab.into_iter().chain([name.clone()])
            })
            .collect();
        let current = wiki.revisions(&titles, false).await?;
        let targets: Vec<(String, String)> = missing
            .into_iter()
            .map(|(unique, name, _)| match main(&name) {
                tab if current.contains_key(&tab) => (unique, tab),
                _ => (unique, name),
            })
            .collect();
        let known: HashMap<String, (i64, i64)> = db::wiki_revisions(&self.pool)
            .await?
            .into_iter()
            .map(|(u, rev, at)| (u, (rev, at)))
            .collect();
        let now = SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs() as i64;
        // extração nova: relê tudo
        let same_extractor = db::export_hash(&self.pool, WIKI, NO_LOCALE)
            .await?
            .as_deref()
            == Some(crate::wiki::EXTRACTOR_VERSION);
        let stale: Vec<&(String, String)> = targets
            .iter()
            .filter(|(unique, name)| {
                current.get(name).is_some_and(|rev| {
                    !same_extractor
                        || known.get(unique).is_none_or(|&(revid, at)| {
                            revid != rev.revid || now - at > WIKI_MAX_AGE.as_secs() as i64
                        })
                })
            })
            .collect();
        let stale_names: Vec<String> = stale.iter().map(|(_, n)| n.clone()).collect();
        let pages = wiki.revisions(&stale_names, true).await?;
        for (unique, name) in stale {
            let Some(page) = pages.get(name) else {
                continue;
            };
            let text = page.wikitext.as_deref().unwrap_or_default();
            let paragraphs = wiki
                .acquisition(&page.title, text)
                .await
                .with_context(|| format!("página {} da wiki", page.title))?;
            let url = wiki.page_url(&page.title);
            db::upsert_wiki(
                &self.pool,
                unique,
                &page.title,
                &url,
                page.revid,
                &paragraphs,
            )
            .await?;
            summary.wiki_fetched += 1;
        }
        let keep: Vec<String> = targets
            .iter()
            .filter(|(_, n)| current.contains_key(n))
            .map(|(u, _)| u.clone())
            .collect();
        db::prune_wiki(&self.pool, &keep).await?;
        let mut tx = self.pool.begin().await?;
        let api = format!("{}/api.php", wiki.base());
        db::save_export_hash(
            &mut tx,
            WIKI,
            NO_LOCALE,
            &api,
            crate::wiki::EXTRACTOR_VERSION,
        )
        .await?;
        tx.commit().await?;
        summary.wiki_pages = keep.len();
        Ok(())
    }

    /// Tabela de drops: uma página HTML sem hash publicado; compara o SHA-256 do conteúdo.
    async fn sync_drops(
        &self,
        url: &str,
        changed: &mut Vec<Changed>,
        summary: &mut Summary,
    ) -> anyhow::Result<()> {
        let html = self.client.fetch_text(url).await?;
        let hash: String = Sha256::digest(html.as_bytes())
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        if db::export_hash(&self.pool, DROPS, NO_LOCALE)
            .await?
            .as_deref()
            == Some(hash.as_str())
        {
            return Ok(());
        }
        let rows = drops::parse(&html);
        // página fora do formato esperado: mantém a versão anterior
        anyhow::ensure!(
            !rows.is_empty(),
            "a tabela de drops não tem nenhuma linha reconhecível"
        );
        let mut tx = self.pool.begin().await?;
        summary.drops = db::replace_drops(&mut tx, &rows).await?;
        db::save_export_hash(&mut tx, DROPS, NO_LOCALE, url, &hash).await?;
        tx.commit().await?;
        changed.push(Changed {
            export: DROPS.into(),
            locale: NO_LOCALE.into(),
            hash,
        });
        Ok(())
    }

    async fn apply_upgrades(
        &self,
        tx: &mut Transaction<'_, Postgres>,
        raw: &Value,
        is_base: bool,
        locale: &str,
        summary: &mut Summary,
    ) -> anyhow::Result<()> {
        let export: UpgradesExport = serde_json::from_value(raw.clone())?;
        let (mods, sets) = export.into_parts();
        if is_base {
            count_effects(&mods, summary);
            summary.mods = mods.len();
            summary.mod_sets = sets.len();
            let with_raw: Vec<(Mod, Value)> =
                mods.into_iter().zip(raw_items(raw, UPGRADES)).collect();
            let sets_raw: Vec<(ModSet, Value)> = sets
                .into_iter()
                .zip(raw_items(raw, "ExportModSet"))
                .collect();
            summary.mods_removed = db::upsert_mods(tx, &with_raw).await?;
            db::upsert_mod_sets(tx, &sets_raw).await?;
        } else {
            summary.translations += db::upsert_translations(tx, locale, &mods).await?;
        }
        Ok(())
    }

    /// Imagens: um único arquivo, sem idioma, listado no índice do inglês.
    async fn sync_manifest(
        &self,
        index: &[IndexEntry],
        changed: &mut Vec<Changed>,
        summary: &mut Summary,
    ) -> anyhow::Result<()> {
        let Some(entry) = index.iter().find(|e| e.export == MANIFEST).cloned() else {
            tracing::warn!("ExportManifest ausente no índice da DE");
            return Ok(());
        };
        if db::export_hash(&self.pool, MANIFEST, NO_LOCALE)
            .await?
            .as_deref()
            == Some(entry.hash.as_str())
        {
            return Ok(());
        }
        tracing::info!(hash = %entry.hash, "baixando ExportManifest");
        let (raw, _): (Value, Value) = self.client.fetch_export(&entry).await?;
        let images: Vec<(String, String, String)> = items::manifest(&raw)
            .into_iter()
            .map(|(name, texture)| {
                let url = self.client.image_url(&texture);
                (name, texture, url)
            })
            .collect();
        let mut tx = self.pool.begin().await?;
        summary.images = db::upsert_images(&mut tx, &images).await?;
        // o manifest bruto (~4 MB) não é guardado em raw_exports: só o hash
        db::save_export_hash(&mut tx, MANIFEST, NO_LOCALE, &entry.file, &entry.hash).await?;
        tx.commit().await?;
        changed.push(Changed {
            export: MANIFEST.into(),
            locale: NO_LOCALE.into(),
            hash: entry.hash,
        });
        Ok(())
    }
}

fn raw_items(raw: &Value, key: &str) -> Vec<Value> {
    raw.get(key)
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default()
}

fn count_effects(mods: &[Mod], summary: &mut Summary) {
    for e in mods.iter().flat_map(|m| &m.effects) {
        match e.kind {
            EffectKind::Stat => summary.effects_stat += 1,
            EffectKind::Triggered => summary.effects_triggered += 1,
            EffectKind::Text => summary.effects_text += 1,
        }
    }
}

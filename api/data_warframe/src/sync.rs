//! Sincronização: compara hashes do índice da DE e só baixa/processa o que mudou.

use std::collections::HashSet;

use serde::Serialize;
use serde_json::{Value, json};
use sqlx::{PgPool, Postgres, Transaction};

use crate::{
    db,
    de::{DeClient, DeError, IndexEntry},
    parse::{
        items::{self, KIND_WARFRAME, KIND_WEAPON},
        mods::{Mod, ModSet, UpgradesExport},
        stats::EffectKind,
    },
};

pub const BASE_LOCALE: &str = "en";
const UPGRADES: &str = "ExportUpgrades";
const WARFRAMES: &str = "ExportWarframes";
const WEAPONS: &str = "ExportWeapons";
const MANIFEST: &str = "ExportManifest";
/// O `ExportManifest` não tem idioma; fica registrado com este "locale".
const NO_LOCALE: &str = "all";

/// Exports por idioma, na ordem em que são processados.
const LOCALIZED: [&str; 3] = [UPGRADES, WARFRAMES, WEAPONS];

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
    pub items_removed: u64,
    pub item_translations: u64,
    pub images: u64,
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
        }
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
                    _ => {
                        let items = if export == WARFRAMES {
                            items::warframes(&raw)
                        } else {
                            items::weapons(&raw)
                        };
                        if is_base {
                            let kind = if export == WARFRAMES {
                                KIND_WARFRAME
                            } else {
                                KIND_WEAPON
                            };
                            if export == WARFRAMES {
                                summary.warframes = items.len();
                            } else {
                                summary.weapons = items.len();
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

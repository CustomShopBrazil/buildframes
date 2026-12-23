//! Sincronização: compara hashes do índice da DE e só baixa/processa o que mudou.

use serde::Serialize;
use serde_json::{Value, json};
use sqlx::PgPool;

use crate::{
    db,
    de::{DeClient, DeError},
    parse::{
        mods::{Mod, ModSet, UpgradesExport},
        stats::EffectKind,
    },
};

pub const BASE_LOCALE: &str = "en";
const UPGRADES: &str = "ExportUpgrades";

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Changed {
    pub export: String,
    pub locale: String,
    pub hash: String,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct Summary {
    pub mods: usize,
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
        let mut base_changed = false;
        for locale in &self.locales {
            let index = self.client.fetch_index(locale).await?;
            let entry = index
                .into_iter()
                .find(|e| e.export == UPGRADES)
                .ok_or_else(|| DeError::MissingExport(format!("{UPGRADES}_{locale}")))?;

            let previous = db::export_hash(&self.pool, UPGRADES, locale).await?;
            let is_base = locale == BASE_LOCALE;
            // se o inglês mudou, reaplica as traduções (pode haver mods novos)
            if previous.as_deref() == Some(entry.hash.as_str()) && (is_base || !base_changed) {
                tracing::debug!(locale, "ExportUpgrades sem mudança");
                continue;
            }

            tracing::info!(locale, hash = %entry.hash, "baixando ExportUpgrades");
            let (export, raw): (UpgradesExport, Value) = self.client.fetch_export(&entry).await?;
            let (mods, sets) = export.into_parts();

            let mut tx = self.pool.begin().await?;
            if is_base {
                let raw_mods = raw_items(&raw, "ExportUpgrades");
                let raw_sets = raw_items(&raw, "ExportModSet");
                count_effects(&mods, summary);
                summary.mods = mods.len();
                summary.mod_sets = sets.len();
                let with_raw: Vec<(Mod, Value)> = mods.into_iter().zip(raw_mods).collect();
                let sets_raw: Vec<(ModSet, Value)> = sets.into_iter().zip(raw_sets).collect();
                summary.mods_removed = db::upsert_mods(&mut tx, &with_raw).await?;
                db::upsert_mod_sets(&mut tx, &sets_raw).await?;
                base_changed = true;
            } else {
                summary.translations += db::upsert_translations(&mut tx, locale, &mods).await?;
            }
            db::save_export(&mut tx, UPGRADES, locale, &entry.file, &entry.hash, &raw).await?;
            tx.commit().await?;

            changed.push(Changed {
                export: UPGRADES.into(),
                locale: locale.clone(),
                hash: entry.hash,
            });
        }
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

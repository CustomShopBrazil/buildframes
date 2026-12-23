//! Acesso ao Postgres. Todas as tabelas ficam no schema `warframe`.

use std::str::FromStr;

use serde_json::Value;
use sqlx::{
    PgPool, Postgres, Transaction,
    postgres::{PgConnectOptions, PgPoolOptions},
};

use crate::parse::mods::{Mod, ModSet};

pub const SCHEMA: &str = "warframe";

/// Conecta com `search_path = warframe`, cria o schema e roda as migrações.
pub async fn connect(url: &str) -> anyhow::Result<PgPool> {
    let opts = PgConnectOptions::from_str(url)?;
    connect_with(opts).await
}

pub async fn connect_with(opts: PgConnectOptions) -> anyhow::Result<PgPool> {
    let opts = opts.options([("search_path", SCHEMA)]);
    let pool = PgPoolOptions::new()
        .max_connections(5)
        .connect_with(opts)
        .await?;
    sqlx::query("CREATE SCHEMA IF NOT EXISTS warframe")
        .execute(&pool)
        .await?;
    sqlx::migrate!("./migrations").run(&pool).await?;
    Ok(pool)
}

pub async fn export_hash(
    pool: &PgPool,
    export: &str,
    locale: &str,
) -> sqlx::Result<Option<String>> {
    sqlx::query_scalar("SELECT hash FROM export_files WHERE export = $1 AND locale = $2")
        .bind(export)
        .bind(locale)
        .fetch_optional(pool)
        .await
}

pub async fn save_export(
    tx: &mut Transaction<'_, Postgres>,
    export: &str,
    locale: &str,
    file: &str,
    hash: &str,
    payload: &Value,
) -> sqlx::Result<()> {
    sqlx::query(
        "INSERT INTO raw_exports (export, locale, hash, payload) VALUES ($1, $2, $3, $4)
         ON CONFLICT (export, locale, hash) DO NOTHING",
    )
    .bind(export)
    .bind(locale)
    .bind(hash)
    .bind(payload)
    .execute(&mut **tx)
    .await?;
    // mantém só as 5 versões mais recentes de cada export/idioma
    sqlx::query(
        "DELETE FROM raw_exports WHERE export = $1 AND locale = $2 AND id NOT IN (
           SELECT id FROM raw_exports WHERE export = $1 AND locale = $2 ORDER BY fetched_at DESC, id DESC LIMIT 5)",
    )
    .bind(export)
    .bind(locale)
    .execute(&mut **tx)
    .await?;
    sqlx::query(
        "INSERT INTO export_files (export, locale, file, hash, fetched_at) VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (export, locale) DO UPDATE SET file = EXCLUDED.file, hash = EXCLUDED.hash, fetched_at = now()",
    )
    .bind(export)
    .bind(locale)
    .bind(file)
    .bind(hash)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

fn json<T: serde::Serialize>(v: &T) -> Value {
    serde_json::to_value(v).expect("serializável")
}

/// Grava os mods em inglês e marca como removidos os que não vieram mais.
pub async fn upsert_mods(
    tx: &mut Transaction<'_, Postgres>,
    mods: &[(Mod, Value)],
) -> sqlx::Result<u64> {
    for (m, raw) in mods {
        sqlx::query(
            "INSERT INTO mods (unique_name, name, description, mod_type, compat_name, polarity, polarity_code,
               rarity, base_drain, fusion_limit, is_exilus, is_augment, augment_for, is_riven, mod_set,
               codex_secret, level_stats, effects, raw)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
             ON CONFLICT (unique_name) DO UPDATE SET
               name = EXCLUDED.name, description = EXCLUDED.description, mod_type = EXCLUDED.mod_type,
               compat_name = EXCLUDED.compat_name, polarity = EXCLUDED.polarity,
               polarity_code = EXCLUDED.polarity_code, rarity = EXCLUDED.rarity,
               base_drain = EXCLUDED.base_drain, fusion_limit = EXCLUDED.fusion_limit,
               is_exilus = EXCLUDED.is_exilus, is_augment = EXCLUDED.is_augment,
               augment_for = EXCLUDED.augment_for, is_riven = EXCLUDED.is_riven, mod_set = EXCLUDED.mod_set,
               codex_secret = EXCLUDED.codex_secret, level_stats = EXCLUDED.level_stats,
               effects = EXCLUDED.effects, raw = EXCLUDED.raw, updated_at = now(), removed_at = NULL",
        )
        .bind(&m.unique_name)
        .bind(&m.name)
        .bind(&m.description)
        .bind(&m.mod_type)
        .bind(&m.compat_name)
        .bind(&m.polarity)
        .bind(&m.polarity_code)
        .bind(&m.rarity)
        .bind(m.base_drain)
        .bind(m.fusion_limit)
        .bind(m.is_exilus)
        .bind(m.is_augment)
        .bind(&m.augment_for)
        .bind(m.is_riven)
        .bind(&m.mod_set)
        .bind(m.codex_secret)
        .bind(json(&m.level_stats))
        .bind(json(&m.effects))
        .bind(raw)
        .execute(&mut **tx)
        .await?;
    }
    let names: Vec<&str> = mods.iter().map(|(m, _)| m.unique_name.as_str()).collect();
    let removed = sqlx::query(
        "UPDATE mods SET removed_at = now() WHERE removed_at IS NULL AND NOT (unique_name = ANY($1))",
    )
    .bind(&names)
    .execute(&mut **tx)
    .await?
    .rows_affected();
    Ok(removed)
}

pub async fn upsert_mod_sets(
    tx: &mut Transaction<'_, Postgres>,
    sets: &[(ModSet, Value)],
) -> sqlx::Result<()> {
    for (s, raw) in sets {
        sqlx::query(
            "INSERT INTO mod_sets (unique_name, num_upgrades, stats, effects, raw) VALUES ($1,$2,$3,$4,$5)
             ON CONFLICT (unique_name) DO UPDATE SET num_upgrades = EXCLUDED.num_upgrades,
               stats = EXCLUDED.stats, effects = EXCLUDED.effects, raw = EXCLUDED.raw,
               updated_at = now(), removed_at = NULL",
        )
        .bind(&s.unique_name)
        .bind(s.num_upgrades)
        .bind(json(&s.stats))
        .bind(json(&s.effects))
        .bind(raw)
        .execute(&mut **tx)
        .await?;
    }
    let names: Vec<&str> = sets.iter().map(|(s, _)| s.unique_name.as_str()).collect();
    sqlx::query("UPDATE mod_sets SET removed_at = now() WHERE removed_at IS NULL AND NOT (unique_name = ANY($1))")
        .bind(&names)
        .execute(&mut **tx)
        .await?;
    Ok(())
}

/// Grava traduções. Ignora mods que ainda não existem em inglês.
pub async fn upsert_translations(
    tx: &mut Transaction<'_, Postgres>,
    locale: &str,
    mods: &[Mod],
) -> sqlx::Result<u64> {
    let mut written = 0;
    for m in mods {
        written += sqlx::query(
            "INSERT INTO mod_translations (unique_name, locale, name, description, level_stats, effects)
             SELECT $1, $2, $3, $4, $5, $6 WHERE EXISTS (SELECT 1 FROM mods WHERE unique_name = $1)
             ON CONFLICT (unique_name, locale) DO UPDATE SET name = EXCLUDED.name,
               description = EXCLUDED.description, level_stats = EXCLUDED.level_stats, effects = EXCLUDED.effects",
        )
        .bind(&m.unique_name)
        .bind(locale)
        .bind(&m.name)
        .bind(&m.description)
        .bind(json(&m.level_stats))
        .bind(json(&m.effects))
        .execute(&mut **tx)
        .await?
        .rows_affected();
    }
    Ok(written)
}

// ---------- execuções ----------

pub async fn start_run(pool: &PgPool) -> sqlx::Result<i64> {
    sqlx::query_scalar("INSERT INTO sync_runs (status) VALUES ('running') RETURNING id")
        .fetch_one(pool)
        .await
}

pub async fn finish_run(
    pool: &PgPool,
    id: i64,
    changed: &Value,
    summary: &Value,
    error: Option<&str>,
) -> sqlx::Result<()> {
    sqlx::query(
        "UPDATE sync_runs SET finished_at = now(), status = $2, changed = $3, summary = $4, error = $5 WHERE id = $1",
    )
    .bind(id)
    .bind(if error.is_some() { "error" } else { "success" })
    .bind(changed)
    .bind(summary)
    .bind(error)
    .execute(pool)
    .await?;
    Ok(())
}

/// Tenta pegar o lock de sincronização (vale entre várias instâncias do serviço).
pub const SYNC_LOCK_KEY: i64 = 0x5746_4441_5441; // "WFDATA"

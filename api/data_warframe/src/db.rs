//! Acesso ao Postgres. Todas as tabelas ficam no schema `warframe`.

use std::str::FromStr;

use serde_json::Value;
use sqlx::{
    PgPool, Postgres, Transaction,
    postgres::{PgConnectOptions, PgPoolOptions},
};

use crate::parse::{
    drops::Drop,
    items::Item,
    mods::{Mod, ModSet},
};

pub const SCHEMA: &str = "warframe";

/// Versão da normalização/conversão. Aumente ao mudar o parser: os exports são
/// reprocessados na próxima sincronização, mesmo sem update da DE.
pub const PARSER_VERSION: i32 = 2;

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
    // com parser antigo conta como "sem hash": força o reprocessamento
    sqlx::query_scalar(
        "SELECT hash FROM export_files WHERE export = $1 AND locale = $2 AND parser_version = $3",
    )
    .bind(export)
    .bind(locale)
    .bind(PARSER_VERSION)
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
    save_export_hash(tx, export, locale, file, hash).await
}

/// Registra o hash atual de um export (sem guardar o JSON bruto).
pub async fn save_export_hash(
    tx: &mut Transaction<'_, Postgres>,
    export: &str,
    locale: &str,
    file: &str,
    hash: &str,
) -> sqlx::Result<()> {
    sqlx::query(
        "INSERT INTO export_files (export, locale, file, hash, fetched_at, parser_version)
         VALUES ($1, $2, $3, $4, now(), $5)
         ON CONFLICT (export, locale) DO UPDATE SET file = EXCLUDED.file, hash = EXCLUDED.hash,
           fetched_at = now(), parser_version = EXCLUDED.parser_version",
    )
    .bind(export)
    .bind(locale)
    .bind(file)
    .bind(hash)
    .bind(PARSER_VERSION)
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

// ---------- warframes e armas ----------

/// Grava os itens de um `kind` (warframe/weapon) e marca como removidos os que não vieram mais.
pub async fn upsert_items(
    tx: &mut Transaction<'_, Postgres>,
    kind: &str,
    items: &[(Item, Value)],
) -> sqlx::Result<u64> {
    for (i, raw) in items {
        sqlx::query(
            "INSERT INTO items (unique_name, kind, category, name, description, passive, mastery_req,
               buildable, codex_secret, stats, abilities, raw)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
             ON CONFLICT (unique_name) DO UPDATE SET
               kind = EXCLUDED.kind, category = EXCLUDED.category, name = EXCLUDED.name,
               description = EXCLUDED.description, passive = EXCLUDED.passive,
               mastery_req = EXCLUDED.mastery_req, buildable = EXCLUDED.buildable,
               codex_secret = EXCLUDED.codex_secret, stats = EXCLUDED.stats,
               abilities = EXCLUDED.abilities, raw = EXCLUDED.raw, updated_at = now(), removed_at = NULL",
        )
        .bind(&i.unique_name)
        .bind(i.kind)
        .bind(&i.category)
        .bind(&i.name)
        .bind(&i.description)
        .bind(&i.passive)
        .bind(i.mastery_req)
        .bind(i.buildable)
        .bind(i.codex_secret)
        .bind(&i.stats)
        .bind(json(&i.abilities))
        .bind(raw)
        .execute(&mut **tx)
        .await?;
    }
    let names: Vec<&str> = items.iter().map(|(i, _)| i.unique_name.as_str()).collect();
    let removed = sqlx::query(
        "UPDATE items SET removed_at = now()
         WHERE kind = $2 AND removed_at IS NULL AND NOT (unique_name = ANY($1))",
    )
    .bind(&names)
    .bind(kind)
    .execute(&mut **tx)
    .await?
    .rows_affected();
    Ok(removed)
}

/// Traduções de warframes/armas. Ignora itens que ainda não existem em inglês.
pub async fn upsert_item_translations(
    tx: &mut Transaction<'_, Postgres>,
    locale: &str,
    items: &[(Item, Value)],
) -> sqlx::Result<u64> {
    let mut written = 0;
    for (i, _) in items {
        written += sqlx::query(
            "INSERT INTO item_translations (unique_name, locale, name, description, passive, abilities)
             SELECT $1, $2, $3, $4, $5, $6 WHERE EXISTS (SELECT 1 FROM items WHERE unique_name = $1)
             ON CONFLICT (unique_name, locale) DO UPDATE SET name = EXCLUDED.name,
               description = EXCLUDED.description, passive = EXCLUDED.passive, abilities = EXCLUDED.abilities",
        )
        .bind(&i.unique_name)
        .bind(locale)
        .bind(&i.name)
        .bind(&i.description)
        .bind(&i.passive)
        .bind(json(&i.abilities))
        .execute(&mut **tx)
        .await?
        .rows_affected();
    }
    Ok(written)
}

/// Grava as imagens do `ExportManifest` de uma vez (são ~20 mil).
pub async fn upsert_images(
    tx: &mut Transaction<'_, Postgres>,
    images: &[(String, String, String)],
) -> sqlx::Result<u64> {
    let names: Vec<&str> = images.iter().map(|(n, _, _)| n.as_str()).collect();
    let textures: Vec<&str> = images.iter().map(|(_, t, _)| t.as_str()).collect();
    let urls: Vec<&str> = images.iter().map(|(_, _, u)| u.as_str()).collect();
    let written = sqlx::query(
        "INSERT INTO images (unique_name, texture, url)
         SELECT DISTINCT ON (n) n, t, u FROM UNNEST($1::text[], $2::text[], $3::text[]) AS x(n, t, u)
         ON CONFLICT (unique_name) DO UPDATE SET texture = EXCLUDED.texture, url = EXCLUDED.url",
    )
    .bind(&names)
    .bind(&textures)
    .bind(&urls)
    .execute(&mut **tx)
    .await?
    .rows_affected();
    Ok(written)
}

/// Troca a tabela de drops inteira (são ~45 mil linhas).
pub async fn replace_drops(
    tx: &mut Transaction<'_, Postgres>,
    drops: &[Drop],
) -> sqlx::Result<u64> {
    sqlx::query("DELETE FROM drops").execute(&mut **tx).await?;
    let col = |f: fn(&Drop) -> &str| drops.iter().map(f).collect::<Vec<_>>();
    let sections = col(|d| &d.section);
    let sources = col(|d| &d.source);
    let items = col(|d| &d.item);
    let details: Vec<Option<&str>> = drops.iter().map(|d| d.detail.as_deref()).collect();
    let rarities: Vec<Option<&str>> = drops.iter().map(|d| d.rarity.as_deref()).collect();
    let chances: Vec<f64> = drops.iter().map(|d| d.chance).collect();
    let source_chances: Vec<Option<f64>> = drops.iter().map(|d| d.source_chance).collect();
    let written = sqlx::query(
        "INSERT INTO drops (section, source, detail, item, item_key, rarity, chance, source_chance)
         SELECT s, src, d, i, lower(i), r, c, sc
         FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::float8[], $7::float8[])
           AS x(s, src, d, i, r, c, sc)",
    )
    .bind(&sections)
    .bind(&sources)
    .bind(&details)
    .bind(&items)
    .bind(&rarities)
    .bind(&chances)
    .bind(&source_chances)
    .execute(&mut **tx)
    .await?
    .rows_affected();
    Ok(written)
}

// ---------- wiki ----------

/// Armas atuais sem nenhuma linha na tabela de drops (mesma regra da rota `/drops`:
/// nome exato ou nome + espaço, sem contar o que pertence a um item de nome maior).
/// Devolve `(unique_name, name)`.
pub async fn weapons_without_drops(pool: &PgPool) -> sqlx::Result<Vec<(String, String)>> {
    sqlx::query_as(
        "SELECT it.unique_name, it.name FROM items it
         WHERE it.kind = 'weapon' AND it.buildable AND it.removed_at IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM drops d
             WHERE (d.item_key = lower(it.name) OR left(d.item_key, length(it.name) + 1) = lower(it.name) || ' ')
               AND NOT EXISTS (
                 SELECT 1 FROM items o WHERE o.removed_at IS NULL AND length(o.name) > length(it.name)
                   AND (d.item_key = lower(o.name) OR left(d.item_key, length(o.name) + 1) = lower(o.name) || ' ')))
         ORDER BY it.name",
    )
    .fetch_all(pool)
    .await
}

/// `unique_name → (revid, lido em)` do que já foi lido da wiki.
pub async fn wiki_revisions(pool: &PgPool) -> sqlx::Result<Vec<(String, i64, i64)>> {
    sqlx::query_as(
        "SELECT item_unique_name, revid, extract(epoch FROM fetched_at)::bigint FROM wiki_acquisition",
    )
    .fetch_all(pool)
    .await
}

pub async fn upsert_wiki(
    pool: &PgPool,
    unique_name: &str,
    title: &str,
    url: &str,
    revid: i64,
    paragraphs: &[String],
) -> sqlx::Result<()> {
    sqlx::query(
        "INSERT INTO wiki_acquisition (item_unique_name, title, url, revid, paragraphs)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (item_unique_name) DO UPDATE
           SET title = EXCLUDED.title, url = EXCLUDED.url, revid = EXCLUDED.revid,
               paragraphs = EXCLUDED.paragraphs, fetched_at = now()",
    )
    .bind(unique_name)
    .bind(title)
    .bind(url)
    .bind(revid)
    .bind(paragraphs)
    .execute(pool)
    .await?;
    Ok(())
}

/// Apaga o que não está mais na lista (arma que ganhou drop, removida ou sem página).
pub async fn prune_wiki(pool: &PgPool, keep: &[String]) -> sqlx::Result<u64> {
    Ok(
        sqlx::query("DELETE FROM wiki_acquisition WHERE NOT (item_unique_name = ANY($1))")
            .bind(keep)
            .execute(pool)
            .await?
            .rows_affected(),
    )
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

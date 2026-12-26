//! API HTTP do data_warframe (consumida pelo api/back).

use std::sync::Arc;

use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::PgPool;
use time::OffsetDateTime;

use crate::sync::{SyncOutcome, Syncer};

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub syncer: Arc<Syncer>,
    /// Se definido, `POST /sync` exige `Authorization: Bearer <token>`.
    pub admin_token: Option<String>,
}

pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/sync/status", get(sync_status))
        .route("/sync", post(sync_now))
        .route("/mods", get(list_mods))
        .route("/mods/{*unique_name}", get(get_mod))
        .route("/items", get(list_items))
        .route("/items/{*unique_name}", get(get_item))
        .route("/drops", get(list_drops))
        .route("/mastery", get(list_mastery))
        .with_state(state)
}

struct ApiError(StatusCode, String);

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

impl From<sqlx::Error> for ApiError {
    fn from(e: sqlx::Error) -> Self {
        tracing::error!(error = %e, "erro no banco");
        ApiError(StatusCode::INTERNAL_SERVER_ERROR, "erro interno".into())
    }
}

type ApiResult<T> = Result<T, ApiError>;

async fn health() -> Json<Value> {
    Json(json!({ "status": "ok", "version": env!("CARGO_PKG_VERSION") }))
}

#[derive(Serialize, sqlx::FromRow)]
struct RunRow {
    id: i64,
    #[serde(with = "time::serde::rfc3339")]
    started_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339::option")]
    finished_at: Option<OffsetDateTime>,
    status: String,
    changed: Value,
    summary: Option<Value>,
    error: Option<String>,
}

#[derive(Serialize, sqlx::FromRow)]
struct ExportRow {
    export: String,
    locale: String,
    file: String,
    hash: String,
    #[serde(with = "time::serde::rfc3339")]
    fetched_at: OffsetDateTime,
}

async fn sync_status(State(s): State<AppState>) -> ApiResult<Json<Value>> {
    let last_run: Option<RunRow> =
        sqlx::query_as("SELECT * FROM sync_runs ORDER BY id DESC LIMIT 1")
            .fetch_optional(&s.pool)
            .await?;
    let last_success: Option<RunRow> =
        sqlx::query_as("SELECT * FROM sync_runs WHERE status = 'success' ORDER BY id DESC LIMIT 1")
            .fetch_optional(&s.pool)
            .await?;
    let exports: Vec<ExportRow> =
        sqlx::query_as("SELECT * FROM export_files ORDER BY export, locale")
            .fetch_all(&s.pool)
            .await?;
    Ok(Json(
        json!({ "last_run": last_run, "last_success": last_success, "exports": exports }),
    ))
}

async fn sync_now(State(s): State<AppState>, headers: HeaderMap) -> ApiResult<Response> {
    if let Some(token) = &s.admin_token {
        let expected = format!("Bearer {token}");
        let given = headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok());
        if given != Some(expected.as_str()) {
            return Err(ApiError(StatusCode::UNAUTHORIZED, "token inválido".into()));
        }
    }
    match s.syncer.sync().await {
        Ok(SyncOutcome::Done(report)) => Ok(Json(report).into_response()),
        Ok(SyncOutcome::AlreadyRunning) => Err(ApiError(
            StatusCode::CONFLICT,
            "sincronização já em andamento".into(),
        )),
        Err(e) => Err(ApiError(
            StatusCode::BAD_GATEWAY,
            format!("falha na sincronização: {e:#}"),
        )),
    }
}

#[derive(Serialize, sqlx::FromRow)]
struct ModRow {
    unique_name: String,
    name: String,
    /// Nome em inglês (o da wiki e da tabela de drops).
    name_en: String,
    description: Option<String>,
    #[serde(rename = "type")]
    mod_type: Option<String>,
    compat_name: Option<String>,
    polarity: Option<String>,
    rarity: Option<String>,
    base_drain: i32,
    /// Rank máximo.
    fusion_limit: i32,
    is_exilus: bool,
    is_augment: bool,
    augment_for: Option<String>,
    is_riven: bool,
    mod_set: Option<String>,
    /// URL oficial da imagem (ExportManifest), se houver.
    image: Option<String>,
    /// Texto por rank, no idioma pedido.
    level_stats: Value,
    /// Efeitos em números (sempre do inglês: chaves de stat estáveis).
    effects: Value,
    #[serde(with = "time::serde::rfc3339")]
    updated_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339::option")]
    removed_at: Option<OffsetDateTime>,
}

// SQL montado em tempo de compilação (literal): só constantes, valores vão por bind.
macro_rules! mods_from {
    () => {
        " FROM mods m LEFT JOIN mod_translations t ON t.unique_name = m.unique_name AND t.locale = $1
           LEFT JOIN images i ON i.unique_name = m.unique_name "
    };
}
macro_rules! mod_select {
    () => {
        concat!(
            "SELECT m.unique_name, COALESCE(t.name, m.name) AS name, m.name AS name_en,
               COALESCE(t.description, m.description) AS description, m.mod_type, m.compat_name, m.polarity,
               m.rarity, m.base_drain, m.fusion_limit, m.is_exilus, m.is_augment, m.augment_for, m.is_riven,
               m.mod_set, i.url AS image, COALESCE(t.level_stats, m.level_stats) AS level_stats, m.effects, m.updated_at, m.removed_at",
            mods_from!()
        )
    };
}
macro_rules! list_filters {
    () => {
        "WHERE ($2::text IS NULL OR m.mod_type = upper($2))
           AND ($3::text IS NULL OR m.compat_name ILIKE $3)
           AND ($4::text IS NULL OR COALESCE(t.name, m.name) ILIKE '%' || $4 || '%')
           AND ($5 OR m.removed_at IS NULL)"
    };
}

#[derive(Deserialize)]
struct ListParams {
    locale: Option<String>,
    #[serde(rename = "type")]
    mod_type: Option<String>,
    compat: Option<String>,
    q: Option<String>,
    #[serde(default)]
    include_removed: bool,
    limit: Option<i64>,
    offset: Option<i64>,
}

async fn list_mods(
    State(s): State<AppState>,
    Query(p): Query<ListParams>,
) -> ApiResult<Json<Value>> {
    let limit = p.limit.unwrap_or(100).clamp(1, MAX_LIMIT);
    let offset = p.offset.unwrap_or(0).max(0);
    let total: i64 = sqlx::query_scalar(concat!("SELECT count(*)", mods_from!(), list_filters!()))
        .bind(&p.locale)
        .bind(&p.mod_type)
        .bind(&p.compat)
        .bind(&p.q)
        .bind(p.include_removed)
        .fetch_one(&s.pool)
        .await?;
    let items: Vec<ModRow> = sqlx::query_as(concat!(
        mod_select!(),
        list_filters!(),
        " ORDER BY 2, m.unique_name LIMIT $6 OFFSET $7"
    ))
    .bind(&p.locale)
    .bind(&p.mod_type)
    .bind(&p.compat)
    .bind(&p.q)
    .bind(p.include_removed)
    .bind(limit)
    .bind(offset)
    .fetch_all(&s.pool)
    .await?;
    Ok(Json(
        json!({ "total": total, "limit": limit, "offset": offset, "items": items }),
    ))
}

/// Máximo por página (cabem todos os mods ou todos os itens montáveis numa chamada).
const MAX_LIMIT: i64 = 2000;

#[derive(Deserialize)]
struct GetParams {
    locale: Option<String>,
}

/// `GET /mods/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod` (o uniqueName sem a barra inicial).
async fn get_mod(
    State(s): State<AppState>,
    Path(unique_name): Path<String>,
    Query(p): Query<GetParams>,
) -> ApiResult<Json<ModRow>> {
    let unique_name = format!("/{}", unique_name.trim_start_matches('/'));
    let row: Option<ModRow> = sqlx::query_as(concat!(mod_select!(), "WHERE m.unique_name = $2"))
        .bind(&p.locale)
        .bind(&unique_name)
        .fetch_optional(&s.pool)
        .await?;
    row.map(Json).ok_or_else(|| {
        ApiError(
            StatusCode::NOT_FOUND,
            format!("mod {unique_name} não encontrado"),
        )
    })
}

// ---------- warframes e armas ----------

#[derive(Serialize, sqlx::FromRow)]
struct ItemRow {
    unique_name: String,
    /// `warframe` ou `weapon`.
    kind: String,
    category: String,
    name: String,
    /// Nome em inglês (o da wiki e da tabela de drops).
    name_en: String,
    description: Option<String>,
    passive: Option<String>,
    mastery_req: i32,
    buildable: bool,
    image: Option<String>,
    stats: Value,
    abilities: Value,
    #[serde(with = "time::serde::rfc3339")]
    updated_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339::option")]
    removed_at: Option<OffsetDateTime>,
}

macro_rules! items_from {
    () => {
        " FROM items it LEFT JOIN item_translations t ON t.unique_name = it.unique_name AND t.locale = $1
           LEFT JOIN images i ON i.unique_name = it.unique_name "
    };
}
macro_rules! item_select {
    () => {
        concat!(
            "SELECT it.unique_name, it.kind, it.category, COALESCE(t.name, it.name) AS name, it.name AS name_en,
               COALESCE(t.description, it.description) AS description, COALESCE(t.passive, it.passive) AS passive,
               it.mastery_req, it.buildable, i.url AS image, it.stats,
               CASE WHEN t.abilities IS NULL OR t.abilities = '[]' THEN it.abilities ELSE t.abilities END AS abilities,
               it.updated_at, it.removed_at",
            items_from!()
        )
    };
}
macro_rules! item_filters {
    () => {
        "WHERE ($2::text IS NULL OR it.kind = $2)
           AND ($3::text IS NULL OR it.category = $3)
           AND ($4::text IS NULL OR COALESCE(t.name, it.name) ILIKE '%' || $4 || '%')
           AND ($5::boolean IS NULL OR it.buildable = $5)
           AND ($6 OR it.removed_at IS NULL)"
    };
}

#[derive(Deserialize)]
struct ItemParams {
    locale: Option<String>,
    kind: Option<String>,
    category: Option<String>,
    q: Option<String>,
    /// Padrão `true`: só o que dá para montar build. `all` = sem filtro.
    buildable: Option<String>,
    #[serde(default)]
    include_removed: bool,
    limit: Option<i64>,
    offset: Option<i64>,
}

async fn list_items(
    State(s): State<AppState>,
    Query(p): Query<ItemParams>,
) -> ApiResult<Json<Value>> {
    let limit = p.limit.unwrap_or(100).clamp(1, MAX_LIMIT);
    let offset = p.offset.unwrap_or(0).max(0);
    let buildable = match p.buildable.as_deref() {
        None | Some("true") => Some(true),
        Some("false") => Some(false),
        _ => None,
    };
    let total: i64 = sqlx::query_scalar(concat!("SELECT count(*)", items_from!(), item_filters!()))
        .bind(&p.locale)
        .bind(&p.kind)
        .bind(&p.category)
        .bind(&p.q)
        .bind(buildable)
        .bind(p.include_removed)
        .fetch_one(&s.pool)
        .await?;
    let items: Vec<ItemRow> = sqlx::query_as(concat!(
        item_select!(),
        item_filters!(),
        " ORDER BY 4, it.unique_name LIMIT $7 OFFSET $8"
    ))
    .bind(&p.locale)
    .bind(&p.kind)
    .bind(&p.category)
    .bind(&p.q)
    .bind(buildable)
    .bind(p.include_removed)
    .bind(limit)
    .bind(offset)
    .fetch_all(&s.pool)
    .await?;
    Ok(Json(
        json!({ "total": total, "limit": limit, "offset": offset, "items": items }),
    ))
}

/// `GET /items/Lotus/Powersuits/Volt/Volt` (o uniqueName sem a barra inicial).
async fn get_item(
    State(s): State<AppState>,
    Path(unique_name): Path<String>,
    Query(p): Query<GetParams>,
) -> ApiResult<Json<ItemRow>> {
    let unique_name = format!("/{}", unique_name.trim_start_matches('/'));
    let row: Option<ItemRow> = sqlx::query_as(concat!(item_select!(), "WHERE it.unique_name = $2"))
        .bind(&p.locale)
        .bind(&unique_name)
        .fetch_optional(&s.pool)
        .await?;
    row.map(Json).ok_or_else(|| {
        ApiError(
            StatusCode::NOT_FOUND,
            format!("item {unique_name} não encontrado"),
        )
    })
}

// ---------- maestria ----------

#[derive(Serialize, sqlx::FromRow)]
struct UpdateRow {
    id: String,
    name: String,
    number: String,
    released: String,
}

#[derive(Serialize, sqlx::FromRow)]
struct NodeRow {
    id: String,
    name: String,
    planet: String,
    mission_type: String,
    mastery_xp: i32,
    min_level: i32,
    max_level: i32,
}

#[derive(Serialize, sqlx::FromRow)]
struct MasteryRow {
    unique_name: String,
    name: String,
    name_en: String,
    category: String,
    image: Option<String>,
    mastery_req: i32,
    /// XP de maestria no rank máximo.
    mastery_xp: i32,
    max_rank: Option<i32>,
    weapon_class: Option<String>,
    /// Dá para abrir em `/items` do back (warframes e armas comuns).
    buildable: bool,
    /// Id em `updates`; `null` = a wiki não informa.
    update: Option<String>,
    /// De onde vem (ver `src/regions.rs`).
    regions: Vec<String>,
    /// Some part only comes from relics that no longer drop.
    vaulted: bool,
    /// `[{id, name, name_en, count}]`; no names = the item's own blueprint. Empty = not built
    /// from parts, `null` = recipes not synced yet.
    parts: Option<Value>,
}

/// `GET /mastery`: os itens que dão maestria, com o update em que saíram e de onde vêm, e
/// as missões do mapa que dão XP (de novo, o mesmo tanto, no Steel Path).
async fn list_mastery(
    State(s): State<AppState>,
    Query(p): Query<GetParams>,
) -> ApiResult<Json<Value>> {
    let items: Vec<MasteryRow> = sqlx::query_as(
        "SELECT it.unique_name, COALESCE(t.name, it.name) AS name, it.name AS name_en, it.category,
           i.url AS image, it.vaulted, it.mastery_req, it.mastery_xp, (it.stats->>'max_rank')::int AS max_rank,
           -- as peças modulares vêm da DE como pistolas
           CASE WHEN it.buildable THEN it.stats->>'weapon_class' END AS weapon_class, it.buildable,
           (SELECT r.update_id FROM wiki_releases r
            WHERE r.unique_name = it.unique_name OR r.name_key = lower(it.name)
            ORDER BY r.name_key = lower(it.name) DESC, r.unique_name = it.unique_name DESC LIMIT 1) AS update,
           ARRAY(SELECT g.region FROM item_regions g WHERE g.item_unique_name = it.unique_name ORDER BY 1) AS regions,
           CASE WHEN EXISTS (SELECT 1 FROM item_parts) THEN COALESCE((
             SELECT jsonb_agg(jsonb_build_object(
               'id', ip.part_unique_name, 'count', ip.count,
               'name', CASE WHEN NOT ip.is_blueprint THEN COALESCE(pt.name, nt.name, pi.name, ne.name) END,
               'name_en', CASE WHEN NOT ip.is_blueprint THEN COALESCE(pi.name, ne.name) END
             ) ORDER BY ip.position)
             FROM item_parts ip
               LEFT JOIN items pi ON pi.unique_name = ip.part_unique_name
               LEFT JOIN item_translations pt ON pt.unique_name = ip.part_unique_name AND pt.locale = $1
               LEFT JOIN part_names ne ON ne.unique_name = ip.part_unique_name AND ne.locale = 'en'
               LEFT JOIN part_names nt ON nt.unique_name = ip.part_unique_name AND nt.locale = $1
             WHERE ip.item_unique_name = it.unique_name
           ), '[]') END AS parts
         FROM items it
           LEFT JOIN item_translations t ON t.unique_name = it.unique_name AND t.locale = $1
           LEFT JOIN images i ON i.unique_name = it.unique_name
         WHERE it.mastery_xp IS NOT NULL AND it.removed_at IS NULL
         ORDER BY it.name, it.unique_name",
    )
    .bind(&p.locale)
    .fetch_all(&s.pool)
    .await?;
    let updates: Vec<UpdateRow> = sqlx::query_as(
        "SELECT id, name, number, released FROM game_updates ORDER BY released DESC, id DESC",
    )
    .fetch_all(&s.pool)
    .await?;
    let nodes: Vec<NodeRow> = sqlx::query_as(
        "SELECT id, name, planet, mission_type, mastery_xp, min_level, max_level
         FROM star_chart_nodes ORDER BY planet, mission_type = 'Solar Rail Junction', name",
    )
    .fetch_all(&s.pool)
    .await?;
    Ok(Json(
        json!({ "updates": updates, "items": items, "nodes": nodes }),
    ))
}

// ---------- drops ----------

#[derive(Serialize, sqlx::FromRow)]
struct DropRow {
    section: String,
    source: String,
    detail: Option<String>,
    item: String,
    rarity: Option<String>,
    chance: f64,
    source_chance: Option<f64>,
    /// Relíquias: `true` se a relíquia ainda cai em alguma missão (senão está fora
    /// de circulação). `null` nas outras fontes.
    relic_available: Option<bool>,
}

#[derive(Deserialize)]
struct DropParams {
    /// uniqueName de um warframe, arma ou mod.
    #[serde(rename = "for")]
    for_unique: Option<String>,
    /// Nome exato, em inglês, como está na tabela (ex.: `Axi A1 Relic`).
    name: Option<String>,
}

macro_rules! drop_columns {
    () => {
        "SELECT section, source, detail, item, rarity, chance, source_chance,
           CASE WHEN d.section = 'relicRewards'
             THEN EXISTS (SELECT 1 FROM drops r WHERE r.item_key = lower(d.source) AND r.section <> 'relicRewards')
           END AS relic_available
         FROM drops d "
    };
}
macro_rules! drop_order {
    () => {
        " ORDER BY COALESCE(d.source_chance, 100) * d.chance DESC, d.source, d.detail LIMIT 500"
    };
}

/// `GET /drops?for=/Lotus/Powersuits/Volt/VoltPrime` ou `GET /drops?name=Axi A1 Relic`.
///
/// Para warframes e armas, entram também as partes (`Volt Prime Neuroptics Blueprint`),
/// sem pegar as de outro item com nome maior (`Braton` não leva `Braton Prime Stock`).
async fn list_drops(
    State(s): State<AppState>,
    Query(p): Query<DropParams>,
) -> ApiResult<Json<Value>> {
    let mut wiki = Value::Null;
    let (name, rows): (String, Vec<DropRow>) = match (&p.for_unique, &p.name) {
        (Some(u), _) => {
            let unique_name = format!("/{}", u.trim_start_matches('/'));
            let item: Option<String> =
                sqlx::query_scalar("SELECT name FROM items WHERE unique_name = $1")
                    .bind(&unique_name)
                    .fetch_optional(&s.pool)
                    .await?;
            if let Some(name) = item {
                wiki = wiki_acquisition(&s.pool, &unique_name).await?;
                let rows = sqlx::query_as(concat!(
                    drop_columns!(),
                    "WHERE (d.item_key = lower($1) OR left(d.item_key, length($1) + 1) = lower($1) || ' ')
                       AND NOT EXISTS (
                         SELECT 1 FROM items o WHERE o.removed_at IS NULL AND length(o.name) > length($1)
                           AND (d.item_key = lower(o.name) OR left(d.item_key, length(o.name) + 1) = lower(o.name) || ' '))",
                    drop_order!()
                ))
                .bind(&name)
                .fetch_all(&s.pool)
                .await?;
                (name, rows)
            } else {
                let name: String =
                    sqlx::query_scalar("SELECT name FROM mods WHERE unique_name = $1")
                        .bind(&unique_name)
                        .fetch_optional(&s.pool)
                        .await?
                        .ok_or_else(|| {
                            ApiError(
                                StatusCode::NOT_FOUND,
                                format!("{unique_name} não encontrado"),
                            )
                        })?;
                let rows = exact_drops(&s.pool, &name).await?;
                (name, rows)
            }
        }
        (None, Some(name)) => (name.clone(), exact_drops(&s.pool, name).await?),
        (None, None) => {
            return Err(ApiError(
                StatusCode::BAD_REQUEST,
                "informe for=<uniqueName> ou name=<nome>".into(),
            ));
        }
    };
    Ok(Json(json!({ "name": name, "items": rows, "wiki": wiki })))
}

/// Como conseguir, segundo a wiki oficial (só itens sem drop catalogado).
async fn wiki_acquisition(pool: &PgPool, unique_name: &str) -> sqlx::Result<Value> {
    let row: Option<(String, String, Vec<String>)> = sqlx::query_as(
        "SELECT title, url, paragraphs FROM wiki_acquisition
         WHERE item_unique_name = $1 AND cardinality(paragraphs) > 0",
    )
    .bind(unique_name)
    .fetch_optional(pool)
    .await?;
    Ok(row.map_or(Value::Null, |(title, url, paragraphs)| {
        json!({
            "title": title,
            "url": url,
            "paragraphs": paragraphs,
            "license": crate::wiki::LICENSE,
            "source": "WARFRAME Wiki",
        })
    }))
}

async fn exact_drops(pool: &PgPool, name: &str) -> sqlx::Result<Vec<DropRow>> {
    sqlx::query_as(concat!(
        drop_columns!(),
        "WHERE d.item_key = lower($1)",
        drop_order!()
    ))
    .bind(name)
    .fetch_all(pool)
    .await
}

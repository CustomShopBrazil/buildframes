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
            "SELECT m.unique_name, COALESCE(t.name, m.name) AS name,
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
            "SELECT it.unique_name, it.kind, it.category, COALESCE(t.name, it.name) AS name,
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

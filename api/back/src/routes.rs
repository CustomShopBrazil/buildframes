//! Rotas da API, todas sob `/api`.

use std::sync::Arc;

use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::get,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::PgPool;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::{
    catalog::{Catalog, CatalogError},
    compat,
};

const DEFAULT_LOCALE: &str = "pt";
/// Tamanho máximo do JSON de uma build (slots, mods, ranks...).
const MAX_BUILD_BYTES: usize = 32 * 1024;

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub catalog: Arc<Catalog>,
}

pub fn router(state: AppState) -> Router {
    Router::new()
        .nest(
            "/api",
            Router::new()
                .route("/health", get(health))
                .route("/arsenal", get(arsenal))
                .route("/items/{*unique_name}", get(item))
                .route("/mods", get(mods_for))
                .route("/builds", get(list_builds).post(create_build))
                .route(
                    "/builds/{id}",
                    get(get_build).put(update_build).delete(delete_build),
                ),
        )
        .with_state(state)
}

// ---------- erros ----------

pub struct ApiError(StatusCode, String);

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

impl From<CatalogError> for ApiError {
    fn from(e: CatalogError) -> Self {
        tracing::error!(error = %e, "catálogo indisponível");
        ApiError(StatusCode::BAD_GATEWAY, e.to_string())
    }
}

fn not_found(what: &str) -> ApiError {
    ApiError(StatusCode::NOT_FOUND, format!("{what} não encontrado"))
}

fn bad_request(msg: &str) -> ApiError {
    ApiError(StatusCode::BAD_REQUEST, msg.into())
}

type ApiResult<T> = Result<T, ApiError>;

#[derive(Serialize)]
struct Health {
    status: &'static str,
    version: &'static str,
}

async fn health() -> Json<Health> {
    Json(Health {
        status: "ok",
        version: env!("CARGO_PKG_VERSION"),
    })
}

// ---------- catálogo ----------

#[derive(Deserialize)]
struct LocaleParam {
    locale: Option<String>,
}

impl LocaleParam {
    fn get(&self) -> &str {
        self.locale.as_deref().unwrap_or(DEFAULT_LOCALE)
    }
}

#[derive(Deserialize)]
struct ArsenalParams {
    category: Option<String>,
    locale: Option<String>,
}

/// Lista leve para a tela do arsenal (sem descrição, habilidades etc.).
async fn arsenal(
    State(s): State<AppState>,
    Query(p): Query<ArsenalParams>,
) -> ApiResult<Json<Vec<Value>>> {
    let snap = s
        .catalog
        .snapshot(p.locale.as_deref().unwrap_or(DEFAULT_LOCALE))
        .await?;
    let list = snap
        .items
        .iter()
        .filter(|i| p.category.as_deref().is_none_or(|c| i["category"] == c))
        .map(|i| {
            json!({
                "unique_name": i["unique_name"], "name": i["name"], "category": i["category"],
                "image": i["image"], "mastery_req": i["mastery_req"],
                "weapon_class": i["stats"]["weapon_class"],
            })
        })
        .collect();
    Ok(Json(list))
}

fn with_slash(unique_name: &str) -> String {
    format!("/{}", unique_name.trim_start_matches('/'))
}

/// `GET /api/items/Lotus/Powersuits/Volt/Volt`
async fn item(
    State(s): State<AppState>,
    Path(unique_name): Path<String>,
    Query(p): Query<LocaleParam>,
) -> ApiResult<Json<Value>> {
    let snap = s.catalog.snapshot(p.get()).await?;
    snap.item(&with_slash(&unique_name))
        .cloned()
        .map(Json)
        .ok_or_else(|| not_found("item"))
}

#[derive(Deserialize)]
struct ModsParams {
    /// uniqueName do warframe/arma.
    #[serde(rename = "for")]
    for_item: String,
    locale: Option<String>,
}

/// `GET /api/mods?for=/Lotus/Powersuits/Volt/Volt`: mods que cabem no item.
async fn mods_for(
    State(s): State<AppState>,
    Query(p): Query<ModsParams>,
) -> ApiResult<Json<Vec<Value>>> {
    let snap = s
        .catalog
        .snapshot(p.locale.as_deref().unwrap_or(DEFAULT_LOCALE))
        .await?;
    let item = snap
        .item(&with_slash(&p.for_item))
        .ok_or_else(|| not_found("item"))?;
    Ok(Json(
        compat::compatible(item, &snap.mods)
            .into_iter()
            .cloned()
            .collect(),
    ))
}

// ---------- builds ----------

#[derive(Serialize, sqlx::FromRow)]
struct Build {
    id: Uuid,
    name: String,
    item_unique_name: String,
    item_name: String,
    item_category: String,
    data: Value,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339")]
    updated_at: OffsetDateTime,
}

#[derive(Deserialize)]
struct BuildInput {
    name: String,
    item_unique_name: String,
    /// Slots, mods, ranks, polaridades e potencializador (formato definido pelo front).
    data: Value,
}

/// Valida a entrada e confere o item no catálogo. Devolve (nome, item).
async fn validate(s: &AppState, input: &BuildInput) -> ApiResult<(String, Value)> {
    let name = input.name.trim();
    if name.is_empty() || name.chars().count() > 80 {
        return Err(bad_request("o nome deve ter de 1 a 80 caracteres"));
    }
    if !input.data.is_object() {
        return Err(bad_request("data deve ser um objeto"));
    }
    if input.data.to_string().len() > MAX_BUILD_BYTES {
        return Err(bad_request("build grande demais"));
    }
    let snap = s.catalog.snapshot(DEFAULT_LOCALE).await?;
    let item = snap
        .item(&input.item_unique_name)
        .cloned()
        .ok_or_else(|| bad_request("item inexistente ou não montável"))?;
    Ok((name.to_string(), item))
}

#[derive(Deserialize)]
struct BuildsParams {
    item: Option<String>,
}

async fn list_builds(
    State(s): State<AppState>,
    Query(p): Query<BuildsParams>,
) -> ApiResult<Json<Vec<Build>>> {
    let rows = sqlx::query_as(
        "SELECT * FROM builds WHERE ($1::text IS NULL OR item_unique_name = $1)
         ORDER BY updated_at DESC LIMIT 200",
    )
    .bind(&p.item)
    .fetch_all(&s.pool)
    .await?;
    Ok(Json(rows))
}

async fn create_build(
    State(s): State<AppState>,
    Json(input): Json<BuildInput>,
) -> ApiResult<(StatusCode, Json<Build>)> {
    let (name, item) = validate(&s, &input).await?;
    let row = sqlx::query_as(
        "INSERT INTO builds (id, name, item_unique_name, item_name, item_category, data)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *",
    )
    .bind(Uuid::new_v4())
    .bind(name)
    .bind(&input.item_unique_name)
    .bind(item["name"].as_str().unwrap_or_default())
    .bind(item["category"].as_str().unwrap_or_default())
    .bind(&input.data)
    .fetch_one(&s.pool)
    .await?;
    Ok((StatusCode::CREATED, Json(row)))
}

async fn get_build(State(s): State<AppState>, Path(id): Path<Uuid>) -> ApiResult<Json<Build>> {
    sqlx::query_as("SELECT * FROM builds WHERE id = $1")
        .bind(id)
        .fetch_optional(&s.pool)
        .await?
        .map(Json)
        .ok_or_else(|| not_found("build"))
}

async fn update_build(
    State(s): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<BuildInput>,
) -> ApiResult<Json<Build>> {
    let (name, item) = validate(&s, &input).await?;
    sqlx::query_as(
        "UPDATE builds SET name = $2, item_unique_name = $3, item_name = $4, item_category = $5,
           data = $6, updated_at = now() WHERE id = $1 RETURNING *",
    )
    .bind(id)
    .bind(name)
    .bind(&input.item_unique_name)
    .bind(item["name"].as_str().unwrap_or_default())
    .bind(item["category"].as_str().unwrap_or_default())
    .bind(&input.data)
    .fetch_optional(&s.pool)
    .await?
    .map(Json)
    .ok_or_else(|| not_found("build"))
}

async fn delete_build(State(s): State<AppState>, Path(id): Path<Uuid>) -> ApiResult<StatusCode> {
    let deleted = sqlx::query("DELETE FROM builds WHERE id = $1")
        .bind(id)
        .execute(&s.pool)
        .await?
        .rows_affected();
    if deleted == 0 {
        return Err(not_found("build"));
    }
    Ok(StatusCode::NO_CONTENT)
}

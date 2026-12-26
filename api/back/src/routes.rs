//! Rotas da API, todas sob `/api`.

use std::sync::Arc;

use axum::{
    Json, Router,
    extract::DefaultBodyLimit,
    extract::{Path, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{delete, get, post},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::PgPool;

use crate::{
    account,
    catalog::{Catalog, CatalogError, DropQuery},
    collection,
    mail::Mailer,
};

const DEFAULT_LOCALE: &str = "pt";

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub catalog: Arc<Catalog>,
    pub mailer: Arc<dyn Mailer>,
    /// Endereço do site, para o link mágico (sem `/` no fim).
    pub public_url: Arc<str>,
}

pub fn router(state: AppState) -> Router {
    Router::new()
        .nest(
            "/api",
            Router::new()
                .route("/health", get(health))
                .route("/arsenal", get(arsenal))
                .route("/items/{*unique_name}", get(item))
                .route("/mods", get(mods))
                .route("/drops", get(drops))
                .route("/mastery", get(mastery))
                .route("/auth/login", post(account::request_login))
                .route("/auth/verify", post(account::verify))
                .route("/auth/me", get(account::me))
                .route("/auth/logout", post(account::logout))
                .route("/account", delete(account::delete_account))
                .route(
                    "/progress",
                    get(account::get_progress).put(account::put_progress),
                )
                .layer(DefaultBodyLimit::max(account::MAX_PROGRESS_BYTES)),
        )
        .with_state(state)
}

// ---------- erros ----------

pub struct ApiError(pub StatusCode, pub String);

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

pub type ApiResult<T> = Result<T, ApiError>;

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
                "unique_name": i["unique_name"], "name": i["name"], "name_en": i["name_en"],
                "category": i["category"],
                "image": i["image"], "mastery_req": i["mastery_req"],
                "weapon_class": i["stats"]["weapon_class"], "max_rank": i["stats"]["max_rank"],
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

/// `GET /api/mods`: todos os mods colecionáveis (um por nome).
async fn mods(
    State(s): State<AppState>,
    Query(p): Query<LocaleParam>,
) -> ApiResult<Json<Vec<Value>>> {
    let snap = s.catalog.snapshot(p.get()).await?;
    Ok(Json(
        collection::mods(&snap.mods).into_iter().cloned().collect(),
    ))
}

/// `GET /api/mastery`: tudo que dá maestria, com o update e as regiões de cada item.
async fn mastery(
    State(s): State<AppState>,
    Query(p): Query<LocaleParam>,
) -> ApiResult<Json<Value>> {
    let found = s.catalog.mastery(p.get()).await?;
    Ok(Json((*found).clone()))
}

#[derive(Deserialize)]
struct DropsParams {
    #[serde(rename = "for")]
    for_unique: Option<String>,
    name: Option<String>,
}

/// `GET /api/drops?for=<uniqueName>` ou `?name=Axi A1 Relic`: tabela de drops oficial.
async fn drops(State(s): State<AppState>, Query(p): Query<DropsParams>) -> ApiResult<Json<Value>> {
    let unique;
    let query = match (&p.for_unique, &p.name) {
        (Some(u), _) => {
            unique = with_slash(u);
            DropQuery::For(&unique)
        }
        (None, Some(n)) if !n.trim().is_empty() && n.len() <= 120 => DropQuery::Name(n.trim()),
        _ => {
            return Err(bad_request(
                "informe for=<uniqueName> ou name=<nome até 120 caracteres>",
            ));
        }
    };
    let found = s
        .catalog
        .drops(query)
        .await?
        .ok_or_else(|| not_found("item"))?;
    Ok(Json((*found).clone()))
}

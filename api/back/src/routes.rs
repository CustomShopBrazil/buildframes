use axum::{Json, Router, routing::get};
use serde::Serialize;

pub fn router() -> Router {
    Router::new().nest(
        "/api",
        Router::new()
            .route("/health", get(health))
            .route("/warframes", get(list_warframes)),
    )
}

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

#[derive(Serialize)]
struct Warframe {
    name: &'static str,
    health: u32,
    shield: u32,
    armor: u32,
    energy: u32,
}

// Dados de exemplo — depois vem de banco / API pública do jogo
async fn list_warframes() -> Json<Vec<Warframe>> {
    Json(vec![
        Warframe { name: "Excalibur", health: 270, shield: 270, armor: 225, energy: 100 },
        Warframe { name: "Mag", health: 270, shield: 450, armor: 65, energy: 140 },
        Warframe { name: "Rhino", health: 300, shield: 450, armor: 190, energy: 100 },
    ])
}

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
        Warframe {
            name: "Excalibur",
            health: 270,
            shield: 270,
            armor: 225,
            energy: 100,
        },
        Warframe {
            name: "Mag",
            health: 270,
            shield: 450,
            armor: 65,
            energy: 140,
        },
        Warframe {
            name: "Rhino",
            health: 300,
            shield: 450,
            armor: 190,
            energy: 100,
        },
    ])
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        body::Body,
        http::{Request, StatusCode},
    };
    use http_body_util::BodyExt;
    use serde_json::Value;
    use tower::ServiceExt;

    async fn get_json(uri: &str) -> (StatusCode, Value) {
        let res = router()
            .oneshot(Request::get(uri).body(Body::empty()).unwrap())
            .await
            .unwrap();
        let status = res.status();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        let json = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
        (status, json)
    }

    #[tokio::test]
    async fn health_retorna_ok_e_versao() {
        let (status, body) = get_json("/api/health").await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["status"], "ok");
        assert_eq!(body["version"], env!("CARGO_PKG_VERSION"));
    }

    #[tokio::test]
    async fn warframes_retorna_lista_com_atributos() {
        let (status, body) = get_json("/api/warframes").await;
        assert_eq!(status, StatusCode::OK);
        let list = body.as_array().expect("deve ser uma lista");
        assert!(!list.is_empty());
        for wf in list {
            for campo in ["name", "health", "shield", "armor", "energy"] {
                assert!(wf.get(campo).is_some(), "campo {campo} ausente em {wf}");
            }
        }
    }

    #[tokio::test]
    async fn rota_inexistente_retorna_404() {
        let (status, _) = get_json("/api/nao-existe").await;
        assert_eq!(status, StatusCode::NOT_FOUND);
    }
}

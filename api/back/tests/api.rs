//! API do back com um data_warframe falso (wiremock) e Postgres real (#[sqlx::test]).

use std::sync::Arc;

use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode, header},
};
use buildsframe_api::{
    catalog::Catalog,
    db,
    mail::MemoryMailer,
    routes::{AppState, router},
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use tower::ServiceExt;
use wiremock::{
    Mock, MockServer, ResponseTemplate,
    matchers::{method, path, query_param},
};

async fn fake_data_warframe() -> MockServer {
    let server = MockServer::start().await;
    let items = json!({ "items": [
        { "unique_name": "/Lotus/Powersuits/Volt/Volt", "name": "Volt", "category": "warframe",
          "name_en": "Volt", "image": "https://img/volt.png", "mastery_req": 0, "stats": { "health": 270 }, "abilities": [] },
        { "unique_name": "/Lotus/Weapons/Tenno/Rifle/Rifle", "name": "Braton", "name_en": "Braton", "category": "primary",
          "image": null, "mastery_req": 0, "stats": { "weapon_class": "rifle", "max_rank": 30 }, "abilities": [] }
    ]});
    let mods = json!({ "items": [
        { "unique_name": "/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod", "name": "Serration",
          "type": "PRIMARY", "compat_name": "Rifle", "fusion_limit": 10, "is_riven": false },
        { "unique_name": "/Lotus/Upgrades/Mods/Warframe/AvatarHealthMaxMod", "name": "Vitality",
          "type": "WARFRAME", "compat_name": "WARFRAME", "fusion_limit": 10, "is_riven": false }
    ]});
    Mock::given(method("GET"))
        .and(path("/items"))
        .respond_with(ResponseTemplate::new(200).set_body_json(items))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/mods"))
        .respond_with(ResponseTemplate::new(200).set_body_json(mods))
        .mount(&server)
        .await;
    server
}

async fn app(opts: PgConnectOptions, data_url: &str) -> Router {
    let pool = db::connect_with(opts).await.unwrap();
    router(AppState {
        pool,
        catalog: Arc::new(Catalog::new(data_url)),
        mailer: Arc::new(MemoryMailer::default()),
        public_url: "http://localhost:5173".into(),
    })
}

async fn call(app: &Router, method: &str, uri: &str, body: Option<Value>) -> (StatusCode, Value) {
    let req = Request::builder()
        .method(method)
        .uri(uri)
        .header(header::CONTENT_TYPE, "application/json")
        .body(body.map_or(Body::empty(), |b| Body::from(b.to_string())))
        .unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    (
        status,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

#[sqlx::test(migrations = false)]
async fn health(_: PgPoolOptions, opts: PgConnectOptions) {
    let app = app(opts, "http://127.0.0.1:9").await;
    let (status, body) = call(&app, "GET", "/api/health", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["status"], "ok");
}

#[sqlx::test(migrations = false)]
async fn arsenal_item_e_colecao_de_mods_vem_do_data_warframe(
    _: PgPoolOptions,
    opts: PgConnectOptions,
) {
    let de = fake_data_warframe().await;
    let app = app(opts, &de.uri()).await;

    let (_, list) = call(&app, "GET", "/api/arsenal?category=warframe", None).await;
    assert_eq!(list.as_array().unwrap().len(), 1);
    assert_eq!(list[0]["name"], "Volt");
    assert_eq!(list[0]["image"], "https://img/volt.png");

    let (status, item) = call(
        &app,
        "GET",
        "/api/items/Lotus/Weapons/Tenno/Rifle/Rifle",
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(item["name"], "Braton");

    let (status, _) = call(&app, "GET", "/api/items/Lotus/Nao/Existe", None).await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    // arsenal leva o rank máximo (XP de maestria) e o nome em inglês (link da wiki)
    let (_, primary) = call(&app, "GET", "/api/arsenal?category=primary", None).await;
    assert_eq!(primary[0]["max_rank"], 30);
    assert_eq!(primary[0]["name_en"], "Braton");
    let (_, all) = call(&app, "GET", "/api/mods", None).await;
    let names: Vec<&str> = all
        .as_array()
        .unwrap()
        .iter()
        .map(|m| m["name"].as_str().unwrap())
        .collect();
    assert_eq!(names, ["Serration", "Vitality"]);
}

#[sqlx::test(migrations = false)]
async fn drops_vem_do_data_warframe_e_ficam_em_cache(_: PgPoolOptions, opts: PgConnectOptions) {
    let de = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/drops"))
        .and(query_param("for", "/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "name": "Serration",
            "items": [{ "section": "missionRewards", "source": "Earth/Mantle (Capture)", "item": "Serration", "chance": 7.69 }]
        })))
        .expect(1)
        .mount(&de)
        .await;
    Mock::given(method("GET"))
        .and(path("/drops"))
        .and(query_param("name", "Axi A1 Relic"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(json!({ "name": "Axi A1 Relic", "items": [] })),
        )
        .mount(&de)
        .await;
    Mock::given(method("GET"))
        .and(path("/drops"))
        .respond_with(
            ResponseTemplate::new(404).set_body_json(json!({ "error": "não encontrado" })),
        )
        .mount(&de)
        .await;
    let app = app(opts, &de.uri()).await;

    for _ in 0..2 {
        let (status, body) = call(
            &app,
            "GET",
            "/api/drops?for=Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod",
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["items"][0]["source"], "Earth/Mantle (Capture)");
    }
    let (status, relic) = call(&app, "GET", "/api/drops?name=Axi%20A1%20Relic", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(relic["name"], "Axi A1 Relic");

    assert_eq!(
        call(&app, "GET", "/api/drops?for=/Lotus/Nada", None)
            .await
            .0,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        call(&app, "GET", "/api/drops", None).await.0,
        StatusCode::BAD_REQUEST
    );
    let long = "x".repeat(121);
    assert_eq!(
        call(&app, "GET", &format!("/api/drops?name={long}"), None)
            .await
            .0,
        StatusCode::BAD_REQUEST
    );
}

#[sqlx::test(migrations = false)]
async fn maestria_repassa_o_idioma_e_so_guarda_resposta_completa(
    _: PgPoolOptions,
    opts: PgConnectOptions,
) {
    let de = MockServer::start().await;
    let body = |updates: Value| {
        ResponseTemplate::new(200).set_body_json(json!({
            "updates": updates,
            "items": [{ "name": "Brysko", "update": "45", "regions": ["tau"] }],
            "nodes": [{ "id": "SolNode27" }]
        }))
    };
    let on = || {
        Mock::given(method("GET"))
            .and(path("/mastery"))
            .and(query_param("locale", "en"))
    };
    // a wiki ainda não foi lida: não fica em cache
    on().respond_with(body(json!([])))
        .up_to_n_times(1)
        .mount(&de)
        .await;
    on().respond_with(body(json!([{ "id": "45", "name": "Warframe: Tau" }])))
        .expect(1)
        .mount(&de)
        .await;
    let app = app(opts, &de.uri()).await;
    let (status, first) = call(&app, "GET", "/api/mastery?locale=en", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(first["updates"], json!([]));
    for _ in 0..2 {
        let (_, b) = call(&app, "GET", "/api/mastery?locale=en", None).await;
        assert_eq!(b["updates"][0]["name"], "Warframe: Tau");
        assert_eq!(b["items"][0]["regions"], json!(["tau"]));
    }
}

#[sqlx::test(migrations = false)]
async fn data_warframe_fora_do_ar_vira_502(_: PgPoolOptions, opts: PgConnectOptions) {
    let app = app(opts, "http://127.0.0.1:9").await;
    let (status, body) = call(&app, "GET", "/api/arsenal", None).await;
    assert_eq!(status, StatusCode::BAD_GATEWAY);
    assert!(body["error"].as_str().unwrap().contains("data_warframe"));
}

#[sqlx::test(migrations = false)]
async fn catalogo_vazio_nao_fica_em_cache(_: PgPoolOptions, opts: PgConnectOptions) {
    let server = MockServer::start().await;
    // primeira resposta: data_warframe ainda sem dados
    Mock::given(method("GET"))
        .and(path("/items"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "items": [] })))
        .up_to_n_times(1)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/items"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "items": [
            { "unique_name": "/Lotus/Powersuits/Volt/Volt", "name": "Volt", "category": "warframe", "stats": {} }
        ]})))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/mods"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "items": [] })))
        .mount(&server)
        .await;
    let app = app(opts, &server.uri()).await;
    let (_, first) = call(&app, "GET", "/api/arsenal", None).await;
    assert_eq!(first.as_array().unwrap().len(), 0);
    let (_, second) = call(&app, "GET", "/api/arsenal", None).await;
    assert_eq!(second.as_array().unwrap().len(), 1);
}

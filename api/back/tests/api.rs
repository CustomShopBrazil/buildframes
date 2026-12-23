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
    routes::{AppState, router},
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use tower::ServiceExt;
use wiremock::{
    Mock, MockServer, ResponseTemplate,
    matchers::{method, path},
};

async fn fake_data_warframe() -> MockServer {
    let server = MockServer::start().await;
    let items = json!({ "items": [
        { "unique_name": "/Lotus/Powersuits/Volt/Volt", "name": "Volt", "category": "warframe",
          "image": "https://img/volt.png", "mastery_req": 0, "stats": { "health": 270 }, "abilities": [] },
        { "unique_name": "/Lotus/Weapons/Tenno/Rifle/Rifle", "name": "Braton", "category": "primary",
          "image": null, "mastery_req": 0, "stats": { "weapon_class": "rifle" }, "abilities": [] }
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
async fn arsenal_item_e_mods_vem_do_data_warframe(_: PgPoolOptions, opts: PgConnectOptions) {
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

    let (_, mods) = call(
        &app,
        "GET",
        "/api/mods?for=/Lotus/Weapons/Tenno/Rifle/Rifle",
        None,
    )
    .await;
    let names: Vec<&str> = mods
        .as_array()
        .unwrap()
        .iter()
        .map(|m| m["name"].as_str().unwrap())
        .collect();
    assert_eq!(names, ["Serration"]);

    let (status, _) = call(&app, "GET", "/api/items/Lotus/Nao/Existe", None).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrations = false)]
async fn data_warframe_fora_do_ar_vira_502(_: PgPoolOptions, opts: PgConnectOptions) {
    let app = app(opts, "http://127.0.0.1:9").await;
    let (status, body) = call(&app, "GET", "/api/arsenal", None).await;
    assert_eq!(status, StatusCode::BAD_GATEWAY);
    assert!(body["error"].as_str().unwrap().contains("data_warframe"));
}

#[sqlx::test(migrations = false)]
async fn crud_de_builds(_: PgPoolOptions, opts: PgConnectOptions) {
    let de = fake_data_warframe().await;
    let app = app(opts, &de.uri()).await;
    let data = json!({ "reactor": true, "slots": [{ "slot": "0", "mod": "/Lotus/Upgrades/Mods/Warframe/AvatarHealthMaxMod", "rank": 10 }] });

    let (status, created) = call(
        &app,
        "POST",
        "/api/builds",
        Some(json!({ "name": "  Volt tanque ", "item_unique_name": "/Lotus/Powersuits/Volt/Volt", "data": data })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(created["name"], "Volt tanque");
    assert_eq!(created["item_name"], "Volt");
    assert_eq!(created["item_category"], "warframe");
    let id = created["id"].as_str().unwrap().to_string();

    let (_, list) = call(
        &app,
        "GET",
        "/api/builds?item=/Lotus/Powersuits/Volt/Volt",
        None,
    )
    .await;
    assert_eq!(list.as_array().unwrap().len(), 1);

    let (status, updated) = call(
        &app,
        "PUT",
        &format!("/api/builds/{id}"),
        Some(json!({ "name": "Volt velocidade", "item_unique_name": "/Lotus/Powersuits/Volt/Volt", "data": {} })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(updated["name"], "Volt velocidade");

    let (status, got) = call(&app, "GET", &format!("/api/builds/{id}"), None).await;
    assert_eq!((status, got["data"].clone()), (StatusCode::OK, json!({})));

    let (status, _) = call(&app, "DELETE", &format!("/api/builds/{id}"), None).await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    let (status, _) = call(&app, "GET", &format!("/api/builds/{id}"), None).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrations = false)]
async fn build_invalida_e_recusada(_: PgPoolOptions, opts: PgConnectOptions) {
    let de = fake_data_warframe().await;
    let app = app(opts, &de.uri()).await;
    for body in [
        json!({ "name": "", "item_unique_name": "/Lotus/Powersuits/Volt/Volt", "data": {} }),
        json!({ "name": "x", "item_unique_name": "/Lotus/Nao/Existe", "data": {} }),
        json!({ "name": "x", "item_unique_name": "/Lotus/Powersuits/Volt/Volt", "data": [1] }),
    ] {
        let (status, _) = call(&app, "POST", "/api/builds", Some(body.clone())).await;
        assert_eq!(status, StatusCode::BAD_REQUEST, "{body}");
    }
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

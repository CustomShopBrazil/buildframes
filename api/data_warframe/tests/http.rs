//! API HTTP: rotas chamadas direto no router (sem subir servidor), com dados sincronizados da DE falsa.
mod common;

use std::sync::Arc;

use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode, header},
};
use common::{FakeDe, fixture, pool, syncer};
use data_warframe::{
    db,
    http::{AppState, router},
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use tower::ServiceExt;

/// Sincroniza as fixtures (en + pt) e devolve o router pronto.
async fn app(opts: PgConnectOptions, admin_token: Option<&str>) -> (Router, FakeDe) {
    let pool = pool(opts).await;
    let de = FakeDe::start().await;
    de.publish("en", "h-en", &fixture("en"), 1).await;
    de.publish("pt", "h-pt", &fixture("pt"), 1).await;
    let s = Arc::new(syncer(&pool, &de.url(), &de.url(), &["en", "pt"]));
    s.sync().await.unwrap();
    let state = AppState {
        pool,
        syncer: s,
        admin_token: admin_token.map(str::to_string),
    };
    (router(state), de)
}

async fn call(app: &Router, req: Request<Body>) -> (StatusCode, Value) {
    let res = app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    (
        status,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

async fn get(app: &Router, uri: &str) -> (StatusCode, Value) {
    call(app, Request::get(uri).body(Body::empty()).unwrap()).await
}

#[sqlx::test(migrations = false)]
async fn health(_: PgPoolOptions, opts: PgConnectOptions) {
    let (app, _de) = app(opts, None).await;
    let (status, body) = get(&app, "/health").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["status"], "ok");
}

#[sqlx::test(migrations = false)]
async fn lista_mods_com_filtros_e_paginacao(_: PgPoolOptions, opts: PgConnectOptions) {
    let (app, _de) = app(opts, None).await;

    let (status, body) = get(&app, "/mods").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["total"], 8);

    let (_, body) = get(&app, "/mods?q=serra").await;
    assert_eq!(body["total"], 1);
    assert_eq!(body["items"][0]["name"], "Serration");
    assert_eq!(body["items"][0]["polarity"], "madurai");
    assert_eq!(body["items"][0]["effects"][0]["ranks"][10]["value"], 165.0);

    let (_, body) = get(&app, "/mods?type=primary").await;
    assert!(
        body["items"]
            .as_array()
            .unwrap()
            .iter()
            .all(|m| m["type"] == "PRIMARY")
    );

    let (_, body) = get(&app, "/mods?limit=3&offset=3").await;
    assert_eq!(
        (
            body["items"].as_array().unwrap().len(),
            body["limit"].as_i64()
        ),
        (3, Some(3))
    );
}

#[sqlx::test(migrations = false)]
async fn busca_um_mod_pelo_unique_name(_: PgPoolOptions, opts: PgConnectOptions) {
    let (app, _de) = app(opts, None).await;

    let (status, body) = get(
        &app,
        "/mods/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod",
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        body["unique_name"],
        "/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod"
    );
    assert_eq!(body["fusion_limit"], 10);

    // em pt: texto traduzido, números continuam os do inglês
    let (_, body) = get(
        &app,
        "/mods/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod?locale=pt",
    )
    .await;
    assert_eq!(body["level_stats"][10][0], "+165% de Dano");
    assert_eq!(body["effects"][0]["stat"], "damage");

    let (status, _) = get(&app, "/mods/Lotus/Nao/Existe").await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrations = false)]
async fn status_da_sincronizacao(_: PgPoolOptions, opts: PgConnectOptions) {
    let (app, _de) = app(opts, None).await;
    let (status, body) = get(&app, "/sync/status").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["last_run"]["status"], "success");
    assert_eq!(body["exports"].as_array().unwrap().len(), 2);
}

#[sqlx::test(migrations = false)]
async fn sync_manual_exige_token_quando_configurado(_: PgPoolOptions, opts: PgConnectOptions) {
    let (app, _de) = app(opts, Some("segredo")).await;

    let (status, _) = call(&app, Request::post("/sync").body(Body::empty()).unwrap()).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    let req = Request::post("/sync")
        .header(header::AUTHORIZATION, "Bearer segredo")
        .body(Body::empty())
        .unwrap();
    let (status, body) = call(&app, req).await;
    assert_eq!(status, StatusCode::OK);
    // nada mudou na DE desde a primeira sincronização
    assert_eq!(body["changed"].as_array().unwrap().len(), 0);
}

#[sqlx::test(migrations = false)]
async fn lista_e_busca_warframes_e_armas(_: PgPoolOptions, opts: PgConnectOptions) {
    let pool = pool(opts).await;
    let de = FakeDe::start().await;
    de.publish_all("en", "h1", 1).await;
    de.publish_all("pt", "h1", 1).await;
    let s = Arc::new(syncer(&pool, &de.url(), &de.url(), &["en", "pt"]));
    s.sync().await.unwrap();
    let app = router(AppState {
        pool,
        syncer: s,
        admin_token: None,
    });

    // padrão: só montáveis
    let (_, body) = get(&app, "/items?kind=weapon").await;
    assert_eq!(body["total"], 4);
    let (_, body) = get(&app, "/items?kind=weapon&buildable=all").await;
    assert_eq!(body["total"], 5);

    let (_, body) = get(&app, "/items?category=warframe&q=volt&locale=pt").await;
    let volt = &body["items"][0];
    assert_eq!(volt["name"], "Volt");
    assert_eq!(volt["name_en"], "Volt");
    assert_eq!(volt["abilities"][0]["name"], "Eletrocussão");

    // nome traduzido para exibir, nome em inglês para a wiki e a tabela de drops
    let (_, body) = get(&app, "/mods?locale=pt&q=Arch-Arma").await;
    assert_eq!(body["items"][0]["name"], "Mod Riven: Arch-Arma");
    assert_eq!(body["items"][0]["name_en"], "Archgun Riven Mod");
    assert!(
        volt["image"]
            .as_str()
            .unwrap()
            .contains("/PublicExport/Lotus/")
    );

    let (status, body) = get(&app, "/items/Lotus/Weapons/Tenno/Rifle/Rifle").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["stats"]["weapon_class"], "rifle");
    assert_eq!(body["stats"]["damage"]["slash"], 8.16);

    let (_, body) = get(&app, "/mods?q=serration").await;
    assert!(body["items"][0]["image"].is_string());

    let (status, _) = get(&app, "/items/Lotus/Nao/Existe").await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrations = false)]
async fn mastery_lists_the_parts_of_each_item(_: PgPoolOptions, opts: PgConnectOptions) {
    let pool = pool(opts).await;
    let de = FakeDe::start().await;
    de.publish_all("en", "h1", 1).await;
    de.publish_all("pt", "h1", 1).await;
    let s = Arc::new(syncer(&pool, &de.url(), &de.url(), &["en", "pt"]));
    s.sync().await.unwrap();
    let app = router(AppState {
        pool: pool.clone(),
        syncer: s,
        admin_token: None,
    });
    let (status, body) = get(&app, "/mastery?locale=pt").await;
    assert_eq!(status, StatusCode::OK);
    let parts = |body: &Value, name: &str| {
        let items = body["items"].as_array().unwrap();
        items.iter().find(|i| i["name_en"] == name).unwrap()["parts"].clone()
    };
    let volt = parts(&body, "Volt");
    assert_eq!(volt.as_array().unwrap().len(), 4);
    // the blueprint comes first and has no name of its own
    assert_eq!(volt[0]["name_en"], Value::Null);
    assert_eq!(volt[1]["name_en"], "Volt Chassis");
    assert_eq!(volt[1]["name"], "Volt: Chassi");
    assert_eq!(volt[1]["count"], 1);
    assert_eq!(parts(&body, "Skana"), json!([]), "only resources");

    // recipes not synced yet: unknown, instead of "no parts"
    sqlx::query("DELETE FROM item_parts")
        .execute(&pool)
        .await
        .unwrap();
    let (_, body) = get(&app, "/mastery").await;
    assert_eq!(parts(&body, "Volt"), Value::Null);
}

#[sqlx::test(migrations = false)]
async fn vaulted_items_have_a_part_that_no_longer_drops(_: PgPoolOptions, opts: PgConnectOptions) {
    let (_, _de) = app(opts.clone(), None).await;
    let pool = pool(opts).await;
    sqlx::query(
        "INSERT INTO items (unique_name, kind, category, name, mastery_req, buildable, codex_secret, stats, abilities, raw, mastery_xp)
         SELECT '/' || n, 'weapon', 'primary', n, 0, true, false, '{}', '[]', '{}', 3000
         FROM unnest(ARRAY['Gone', 'Gone Prime', 'Here Prime', 'Mixed Prime']) n",
    )
    .execute(&pool)
    .await
    .unwrap();
    let drop = async |section: &str, source: &str, item: &str| {
        sqlx::query("INSERT INTO drops (section, source, item, item_key, chance) VALUES ($1, $2, $3, lower($3), 10)")
            .bind(section)
            .bind(source)
            .bind(item)
            .execute(&pool)
            .await
            .unwrap();
    };
    // Lith A1 still drops in a mission; Lith B1 is vaulted
    drop("missionRewards", "Earth/E Prime", "Lith A1 Relic").await;
    drop("relicRewards", "Lith B1 Relic", "Gone Prime Barrel").await;
    drop("relicRewards", "Lith B1 Relic", "Here Prime Barrel").await;
    drop("relicRewards", "Lith A1 Relic", "Here Prime Barrel").await;
    drop("relicRewards", "Lith A1 Relic", "Mixed Prime Barrel").await;
    drop("relicRewards", "Lith B1 Relic", "Mixed Prime Stock").await;
    let vaulted = async || -> Vec<String> {
        db::rebuild_vaulted(&pool).await.unwrap();
        sqlx::query_scalar("SELECT name FROM items WHERE vaulted ORDER BY name")
            .fetch_all(&pool)
            .await
            .unwrap()
    };
    assert_eq!(vaulted().await, ["Gone Prime", "Mixed Prime"]);

    // the relic came back
    drop("missionRewards", "Earth/E Prime", "Lith B1 Relic").await;
    assert!(vaulted().await.is_empty());
}

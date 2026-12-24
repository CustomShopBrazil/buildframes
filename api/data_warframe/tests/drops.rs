//! Tabela de drops: sincronização (página da DE falsa) e a rota `GET /drops`.
mod common;

use std::sync::Arc;

use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode},
};
use common::{DROPTABLES, FakeDe, pool, syncer};
use data_warframe::{
    http::{AppState, router},
    sync::{SyncOutcome, SyncReport, Syncer},
};
use http_body_util::BodyExt;
use serde_json::Value;
use sqlx::{
    PgPool,
    postgres::{PgConnectOptions, PgPoolOptions},
};
use tower::ServiceExt;

fn done(outcome: SyncOutcome) -> SyncReport {
    match outcome {
        SyncOutcome::Done(r) => r,
        SyncOutcome::AlreadyRunning => panic!("não deveria estar em andamento"),
    }
}

async fn setup(opts: PgConnectOptions, html: &str, downloads: u64) -> (PgPool, FakeDe, Syncer) {
    let pool = pool(opts).await;
    let de = FakeDe::start().await;
    de.publish_all("en", "h1", 1).await;
    de.publish_drops(html, downloads).await;
    let s = syncer(&pool, &de.url(), &de.url(), &["en"]).with_drops(de.drops_url());
    (pool, de, s)
}

async fn get(app: &Router, uri: &str) -> (StatusCode, Value) {
    let res = app
        .clone()
        .oneshot(Request::get(uri).body(Body::empty()).unwrap())
        .await
        .unwrap();
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    (
        status,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

fn items(body: &Value) -> Vec<String> {
    body["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|d| {
            format!(
                "{} @ {}",
                d["item"].as_str().unwrap(),
                d["source"].as_str().unwrap()
            )
        })
        .collect()
}

#[sqlx::test(migrations = false)]
async fn sincroniza_e_so_regrava_quando_a_pagina_muda(_: PgPoolOptions, opts: PgConnectOptions) {
    let (pool, _de, s) = setup(opts, DROPTABLES, 2).await;
    let first = done(s.sync().await.unwrap());
    // 11 linhas: as da seção "por mod" (repetidas) ficam de fora
    assert_eq!(first.summary.drops, 11);
    assert!(first.changed.iter().any(|c| c.export == "droptables"));
    let second = done(s.sync().await.unwrap());
    assert_eq!(second.summary.drops, 0, "mesma página: nada a regravar");
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM drops")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(n, 11);
}

#[sqlx::test(migrations = false)]
async fn pagina_invalida_nao_apaga_os_drops(_: PgPoolOptions, opts: PgConnectOptions) {
    let pool = pool(opts).await;
    let good = FakeDe::start().await;
    good.publish_all("en", "h1", 1).await;
    good.publish_drops(DROPTABLES, 1).await;
    done(
        syncer(&pool, &good.url(), &good.url(), &["en"])
            .with_drops(good.drops_url())
            .sync()
            .await
            .unwrap(),
    );

    let broken = FakeDe::start().await;
    broken.publish_all("en", "h1", 0).await;
    broken.publish_drops("<html>manutenção</html>", 1).await;
    let report = done(
        syncer(&pool, &broken.url(), &broken.url(), &["en"])
            .with_drops(broken.drops_url())
            .sync()
            .await
            .unwrap(),
    );
    assert!(
        report
            .summary
            .drops_error
            .unwrap()
            .contains("nenhuma linha")
    );
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM drops")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(n, 11);
}

#[sqlx::test(migrations = false)]
async fn rota_de_drops(_: PgPoolOptions, opts: PgConnectOptions) {
    let (pool, _de, s) = setup(opts, DROPTABLES, 1).await;
    done(s.sync().await.unwrap());
    // um item de nome maior ("Braton Prime") fica com as próprias partes
    sqlx::query(
        "INSERT INTO items (unique_name, kind, category, name, stats, raw)
         VALUES ('/Lotus/Weapons/Tenno/Rifle/BratonPrime', 'weapon', 'primary', 'Braton Prime', '{}', '{}')",
    )
    .execute(&pool)
    .await
    .unwrap();
    let app = router(AppState {
        pool,
        syncer: Arc::new(s),
        admin_token: None,
    });

    let (st, body) = get(&app, "/drops?for=/Lotus/Weapons/Tenno/Rifle/Rifle").await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(body["name"], "Braton");
    // "Lexicon" não é do Lex; "Braton Prime Stock" é do Braton Prime
    assert_eq!(items(&body), ["Braton Blueprint @ Vor"]);

    let (_, prime) = get(&app, "/drops?for=Lotus/Weapons/Tenno/Rifle/BratonPrime").await;
    let rows = prime["items"].as_array().unwrap();
    assert_eq!(rows.len(), 3);
    assert_eq!(rows[0]["source"], "Axi A1 Relic");
    assert_eq!(rows[0]["detail"], "Intact");
    // a Axi A1 cai na Earth/Mantle: ainda em circulação
    assert_eq!(rows[0]["relic_available"], true);
    // a Neo B1 não cai em nenhuma missão: fora de circulação
    let neo = rows.iter().find(|r| r["source"] == "Neo B1 Relic").unwrap();
    assert_eq!(neo["relic_available"], false);

    let (_, volt) = get(&app, "/drops?for=/Lotus/Powersuits/Volt/Volt").await;
    assert_eq!(volt["items"][0]["detail"], "Rotation C");

    // mod: nome exato, ordenado pela chance efetiva (missão 7,69% > inimigo 15% × 12,5%)
    let (_, serration) = get(
        &app,
        "/drops?for=/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod",
    )
    .await;
    assert_eq!(
        items(&serration),
        [
            "Serration @ Earth/Mantle (Capture)",
            "Serration @ Tusk Thumper"
        ]
    );
    assert_eq!(serration["items"][1]["source_chance"], 15.0);

    let (_, relic) = get(&app, "/drops?name=axi%20a1%20relic").await;
    assert_eq!(items(&relic), ["Axi A1 Relic @ Earth/Mantle (Capture)"]);
    assert_eq!(relic["items"][0]["relic_available"], Value::Null);

    assert_eq!(
        get(&app, "/drops?for=/Lotus/Nada").await.0,
        StatusCode::NOT_FOUND
    );
    assert_eq!(get(&app, "/drops").await.0, StatusCode::BAD_REQUEST);
}

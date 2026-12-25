//! Cruzamento com a wiki oficial: armas sem drop catalogado ganham o texto da
//! seção de aquisição (wiki falsa com a mesma API do MediaWiki).
mod common;

use axum::{body::Body, http::Request};
use common::{DROPTABLES, FakeDe, pool, syncer};
use data_warframe::{
    http::{AppState, router},
    sync::{SyncOutcome, SyncReport},
    wiki::WikiClient,
    wiki_data::{ITEM_MODULES, MISSION_MODULE, VERSION_MODULE},
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use std::sync::Arc;
use tower::ServiceExt;
use wiremock::{
    Mock, MockServer, ResponseTemplate,
    matchers::{body_string_contains, method, path},
};

fn done(outcome: SyncOutcome) -> SyncReport {
    match outcome {
        SyncOutcome::Done(r) => r,
        SyncOutcome::AlreadyRunning => panic!("não deveria estar em andamento"),
    }
}

const LEX_PAGE: &str = "{{Weapon infobox}}\n==Acquisition==\nA built Lex can be purchased from the [[Market]] for {{cc|50,000}}.\n\n==Notes==\nx";
const LEX_HTML: &str = r#"<div class="mw-parser-output"><p>A built <a href="/w/Lex">Lex</a> can be purchased from the <a href="/w/Market">Market</a> for <b class="creditCon"><span class="textSelect"><span style="display:none" class="sortkey">50,000&#160;<a href="/w/Credits">Credits</a></span><span class="mobile-hidden"><img src="/c.png" />&#160;<span class="creditValue">50,000</span></span></span></b>.</p><table><tr><td><p>15,000</p></td></tr></table></div>"#;

/// Hek tem página sem seção de aquisição, Lex tem a seção e Skana não tem página.
async fn fake_wiki(server: &MockServer, lex_revid: i64, renders: u64) {
    let pages = json!({ "query": {
        "normalized": [],
        "pages": [
            { "title": "Hek", "revisions": [{ "revid": 7 }] },
            { "title": "Lex", "revisions": [{ "revid": lex_revid }] },
            { "title": "Skana", "missing": true },
        ]
    }});
    Mock::given(method("POST"))
        .and(path("/api.php"))
        .and(body_string_contains("rvprop=ids&"))
        .respond_with(ResponseTemplate::new(200).set_body_json(pages))
        .mount(server)
        .await;
    let content = json!({ "query": { "pages": [
        { "title": "Hek", "revisions": [{ "revid": 7, "slots": { "main": { "content": "==Notes==\nsem aquisição" } } }] },
        { "title": "Lex", "revisions": [{ "revid": lex_revid, "slots": { "main": { "content": LEX_PAGE } } }] },
    ]}});
    Mock::given(method("POST"))
        .and(path("/api.php"))
        .and(body_string_contains("rvprop=ids%7Ccontent"))
        .respond_with(ResponseTemplate::new(200).set_body_json(content))
        .mount(server)
        .await;
    Mock::given(method("POST"))
        .and(path("/api.php"))
        .and(body_string_contains("action=parse"))
        .and(body_string_contains("title=Lex"))
        .respond_with(
            ResponseTemplate::new(200).set_body_json(json!({ "parse": { "text": LEX_HTML } })),
        )
        .expect(renders)
        .mount(server)
        .await;
}

async fn drops_for(pool: &sqlx::PgPool, s: Arc<data_warframe::sync::Syncer>, u: &str) -> Value {
    let app = router(AppState {
        pool: pool.clone(),
        syncer: s,
        admin_token: None,
    });
    let res = app
        .oneshot(
            Request::get(format!("/drops?for={u}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    serde_json::from_slice(&res.into_body().collect().await.unwrap().to_bytes()).unwrap()
}

#[sqlx::test(migrations = false)]
async fn armas_sem_drop_ganham_o_texto_da_wiki(_: PgPoolOptions, opts: PgConnectOptions) {
    let pool = pool(opts).await;
    let de = FakeDe::start().await;
    de.publish_all("en", "h1", 1).await;
    de.publish_drops(DROPTABLES, 2).await;
    let wiki = MockServer::start().await;
    fake_wiki(&wiki, 10, 1).await;
    let client = WikiClient::new(&wiki.uri(), "data-warframe-test").without_pause();
    let s = Arc::new(
        syncer(&pool, &de.url(), &de.url(), &["en"])
            .with_drops(de.drops_url())
            .with_wiki(Some(client)),
    );

    let first = done(s.sync().await.unwrap());
    assert_eq!(first.summary.wiki_error, None);
    // Hek e Lex têm página; Braton tem drop, e Skana não tem página
    assert_eq!(first.summary.wiki_pages, 2);
    assert_eq!(first.summary.wiki_fetched, 2);

    let lex = drops_for(&pool, s.clone(), "Lotus/Weapons/Tenno/Pistol/HeavyPistol").await;
    assert_eq!(lex["items"], json!([]));
    assert_eq!(
        lex["wiki"],
        json!({
            "title": "Lex",
            "url": format!("{}/w/Lex", wiki.uri()),
            "paragraphs": ["A built Lex can be purchased from the Market for 50,000 Credits."],
            "license": "CC BY-NC-SA 3.0",
            "source": "WARFRAME Wiki",
        })
    );
    // página sem seção de aquisição: nada a mostrar
    let hek = drops_for(&pool, s.clone(), "Lotus/Weapons/Tenno/Shotgun/QuadShotgun").await;
    assert_eq!(hek["wiki"], Value::Null);
    // arma com drop catalogado não consulta a wiki
    let braton = drops_for(&pool, s.clone(), "Lotus/Weapons/Tenno/Rifle/Rifle").await;
    assert!(!braton["items"].as_array().unwrap().is_empty());
    assert_eq!(braton["wiki"], Value::Null);

    // mesma revisão: não relê nem renderiza de novo (renders = 1)
    let second = done(s.sync().await.unwrap());
    assert_eq!(second.summary.wiki_pages, 2);
    assert_eq!(second.summary.wiki_fetched, 0);
}

#[sqlx::test(migrations = false)]
async fn revisao_nova_relê_a_pagina(_: PgPoolOptions, opts: PgConnectOptions) {
    let pool = pool(opts).await;
    let de = FakeDe::start().await;
    de.publish_all("en", "h1", 1).await;
    de.publish_drops(DROPTABLES, 2).await;
    let wiki = MockServer::start().await;
    fake_wiki(&wiki, 10, 1).await;
    let client = WikiClient::new(&wiki.uri(), "data-warframe-test").without_pause();
    let s = syncer(&pool, &de.url(), &de.url(), &["en"])
        .with_drops(de.drops_url())
        .with_wiki(Some(client));
    done(s.sync().await.unwrap());

    wiki.reset().await;
    fake_wiki(&wiki, 11, 1).await;
    let again = done(s.sync().await.unwrap());
    assert_eq!(again.summary.wiki_fetched, 1, "só o Lex mudou");
    let revid: i64 = sqlx::query_scalar("SELECT revid FROM wiki_acquisition WHERE title = 'Lex'")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(revid, 11);
}

#[sqlx::test(migrations = false)]
async fn wiki_fora_do_ar_nao_derruba_a_sincronizacao(_: PgPoolOptions, opts: PgConnectOptions) {
    let pool = pool(opts).await;
    let de = FakeDe::start().await;
    de.publish_all("en", "h1", 1).await;
    de.publish_drops(DROPTABLES, 1).await;
    let wiki = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(503))
        .mount(&wiki)
        .await;
    let client = WikiClient::new(&wiki.uri(), "data-warframe-test").without_pause();
    let s = syncer(&pool, &de.url(), &de.url(), &["en"])
        .with_drops(de.drops_url())
        .with_wiki(Some(client));
    let report = done(s.sync().await.unwrap());
    assert!(report.summary.wiki_error.unwrap().contains("503"));
    assert_eq!(report.summary.drops, 11, "o resto foi gravado");
}

#[sqlx::test(migrations = false)]
async fn sem_tabela_de_drops_nao_le_as_paginas_da_wiki(_: PgPoolOptions, opts: PgConnectOptions) {
    let pool = pool(opts).await;
    let de = FakeDe::start().await;
    de.publish_all("en", "h1", 1).await;
    let wiki = MockServer::start().await;
    // só os módulos de dados são consultados (e a falha deles não interrompe)
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(500))
        .expect(1)
        .mount(&wiki)
        .await;
    let client = WikiClient::new(&wiki.uri(), "data-warframe-test").without_pause();
    let s = syncer(&pool, &de.url(), &de.url(), &["en"]).with_wiki(Some(client));
    let report = done(s.sync().await.unwrap());
    assert_eq!(report.summary.wiki_error, None);
    assert_eq!(report.summary.wiki_pages, 0);
    assert!(report.summary.wiki_data_error.is_some());
}

/// Módulos de dados falsos: só as armas primárias têm itens.
async fn fake_modules(server: &MockServer, content_reads: u64) {
    let titles: Vec<&str> = [VERSION_MODULE, MISSION_MODULE]
        .into_iter()
        .chain(ITEM_MODULES)
        .collect();
    let ids: Vec<Value> = titles
        .iter()
        .map(|t| json!({ "title": t, "revisions": [{ "revid": 5 }] }))
        .collect();
    Mock::given(method("POST"))
        .and(body_string_contains("rvprop=ids&"))
        .and(body_string_contains("Module%3AVersion"))
        .respond_with(
            ResponseTemplate::new(200).set_body_json(json!({ "query": { "pages": ids } })),
        )
        .with_priority(1)
        .mount(server)
        .await;
    for title in titles {
        let lua = match title {
            VERSION_MODULE => {
                r#"{ { Name = "Update 38.0", Aliases = { "38", "38.0", "Warframe: 1999" }, ShortName = "U38", Date = "2024-12-13" } }"#
            }
            MISSION_MODULE => {
                r#"{ { Name = "E Prime", Planet = "Earth", Type = "Exterminate", MinLevel = 1, MaxLevel = 3, MasteryExp = 24, InternalName = "SolNode27" } }"#
            }
            "Module:Weapons/data/primary" => {
                r#"return { Hek = { Name = "Hek", InternalName = "/Lotus/Weapons/Tenno/Shotgun/QuadShotgun", Introduced = "38.0.2" } }"#
            }
            _ => "return {}",
        };
        let page = json!({ "query": { "pages": [
            { "title": title, "revisions": [{ "revid": 5, "slots": { "main": { "content": lua } } }] }
        ]}});
        let asked = title.replace(':', "%3A").replace('/', "%2F");
        Mock::given(method("POST"))
            .and(body_string_contains("rvprop=ids%7Ccontent"))
            .and(body_string_contains(format!("titles={asked}")))
            .respond_with(ResponseTemplate::new(200).set_body_json(page))
            .with_priority(1)
            .expect(content_reads)
            .mount(server)
            .await;
    }
}

#[sqlx::test(migrations = false)]
async fn rota_de_maestria_cruza_update_e_regiao(_: PgPoolOptions, opts: PgConnectOptions) {
    let pool = pool(opts).await;
    let de = FakeDe::start().await;
    de.publish_all("en", "h1", 1).await;
    de.publish_drops(DROPTABLES, 2).await;
    let wiki = MockServer::start().await;
    fake_wiki(&wiki, 10, 1).await;
    fake_modules(&wiki, 1).await;
    let client = WikiClient::new(&wiki.uri(), "data-warframe-test").without_pause();
    let s = Arc::new(
        syncer(&pool, &de.url(), &de.url(), &["en"])
            .with_drops(de.drops_url())
            .with_wiki(Some(client)),
    );
    let first = done(s.sync().await.unwrap());
    assert_eq!(first.summary.wiki_data_error, None);
    assert_eq!(first.summary.wiki_releases, 1);
    // mesmas revisões: não baixa os módulos de novo (content_reads = 1)
    assert_eq!(done(s.sync().await.unwrap()).summary.wiki_releases, 0);

    let app = router(AppState {
        pool: pool.clone(),
        syncer: s,
        admin_token: None,
    });
    let res = app
        .oneshot(Request::get("/mastery").body(Body::empty()).unwrap())
        .await
        .unwrap();
    let body: Value =
        serde_json::from_slice(&res.into_body().collect().await.unwrap().to_bytes()).unwrap();
    assert_eq!(
        body["updates"],
        json!([{ "id": "38", "name": "Warframe: 1999", "number": "38", "released": "2024-12-13" }])
    );
    assert_eq!(
        body["nodes"],
        json!([{
            "id": "SolNode27", "name": "E Prime", "planet": "Earth", "mission_type": "Exterminate",
            "mastery_xp": 24, "min_level": 1, "max_level": 3
        }])
    );
    let find = |name: &str| {
        let items = body["items"].as_array().unwrap();
        items.iter().find(|i| i["name"] == name).unwrap().clone()
    };
    assert_eq!(find("Hek")["update"], "38");
    assert_eq!(find("Hek")["regions"], json!(["other"]));
    assert_eq!(find("Hek")["mastery_xp"], 3000);
    assert_eq!(find("Lex")["update"], Value::Null);
    assert_eq!(find("Lex")["regions"], json!(["market"]));
}

#[sqlx::test(migrations = false)]
async fn extracao_nova_rele_tudo(_: PgPoolOptions, opts: PgConnectOptions) {
    let pool = pool(opts).await;
    let de = FakeDe::start().await;
    de.publish_all("en", "h1", 1).await;
    de.publish_drops(DROPTABLES, 2).await;
    let wiki = MockServer::start().await;
    fake_wiki(&wiki, 10, 2).await;
    let client = WikiClient::new(&wiki.uri(), "data-warframe-test").without_pause();
    let s = syncer(&pool, &de.url(), &de.url(), &["en"])
        .with_drops(de.drops_url())
        .with_wiki(Some(client));
    done(s.sync().await.unwrap());
    // como se a versão gravada fosse de uma extração antiga
    sqlx::query("UPDATE export_files SET hash = 'wiki-0' WHERE export = 'wiki_acquisition'")
        .execute(&pool)
        .await
        .unwrap();
    let again = done(s.sync().await.unwrap());
    assert_eq!(
        again.summary.wiki_fetched, 2,
        "mesma revisão, mas extração nova"
    );
}

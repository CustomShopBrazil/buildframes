//! Sincronização ponta a ponta: DE falsa (wiremock) + Postgres real (banco temporário por teste).
mod common;

use common::{FakeDe, fixture, pool, syncer};
use data_warframe::sync::{SyncOutcome, SyncReport};
use serde_json::Value;
use sqlx::{
    PgPool,
    postgres::{PgConnectOptions, PgPoolOptions},
};
use wiremock::{Mock, MockServer, ResponseTemplate, matchers::any};

fn done(outcome: SyncOutcome) -> SyncReport {
    match outcome {
        SyncOutcome::Done(r) => r,
        SyncOutcome::AlreadyRunning => panic!("não deveria estar em andamento"),
    }
}

async fn count(pool: &PgPool, sql: &'static str) -> i64 {
    sqlx::query_scalar(sql).fetch_one(pool).await.unwrap()
}

#[sqlx::test(migrations = false)]
async fn sincroniza_mods_e_traducoes(_: PgPoolOptions, opts: PgConnectOptions) {
    let pool = pool(opts).await;
    let de = FakeDe::start().await;
    de.publish("en", "h-en-1", &fixture("en"), 1).await;
    de.publish("pt", "h-pt-1", &fixture("pt"), 1).await;

    let report = done(
        syncer(&pool, &de.url(), &de.url(), &["en", "pt"])
            .sync()
            .await
            .unwrap(),
    );

    assert_eq!(report.changed.len(), 2);
    assert_eq!(report.summary.mods, 8);
    assert_eq!(report.summary.translations, 8);
    assert!(report.summary.effects_stat > 0 && report.summary.effects_triggered > 0);
    assert_eq!(count(&pool, "SELECT count(*) FROM mods").await, 8);
    assert_eq!(count(&pool, "SELECT count(*) FROM mod_sets").await, 1);
    assert_eq!(count(&pool, "SELECT count(*) FROM raw_exports").await, 2);

    // a DE mantém o nome da maioria dos mods em inglês e traduz os textos de efeito
    let (level_stats, effects): (Value, Value) = sqlx::query_as(
        "SELECT t.level_stats, m.effects FROM mods m JOIN mod_translations t USING (unique_name)
         WHERE m.unique_name = '/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod' AND t.locale = 'pt'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(level_stats[10][0], "+165% de Dano");
    let riven_pt: String = sqlx::query_scalar(
        "SELECT name FROM mod_translations WHERE locale = 'pt' AND unique_name LIKE '%ArchgunRandomModRare'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(riven_pt, "Mod Riven: Arch-Arma");
    assert_eq!(effects[0]["stat"], "damage");
    assert_eq!(effects[0]["ranks"][10]["value"], 165.0);

    let status: String = sqlx::query_scalar("SELECT status FROM sync_runs")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(status, "success");
}

#[sqlx::test(migrations = false)]
async fn sem_mudanca_nao_baixa_de_novo(_: PgPoolOptions, opts: PgConnectOptions) {
    let pool = pool(opts).await;
    let de = FakeDe::start().await;
    // expect(1): o export só pode ser baixado uma vez nas duas sincronizações
    de.publish("en", "h-en-1", &fixture("en"), 1).await;
    let s = syncer(&pool, &de.url(), &de.url(), &["en"]);

    done(s.sync().await.unwrap());
    let second = done(s.sync().await.unwrap());

    assert!(second.changed.is_empty());
    assert_eq!(
        count(
            &pool,
            "SELECT count(*) FROM sync_runs WHERE status = 'success'"
        )
        .await,
        2
    );
}

#[sqlx::test(migrations = false)]
async fn mod_que_saiu_do_export_fica_marcado_como_removido(
    _: PgPoolOptions,
    opts: PgConnectOptions,
) {
    let pool = pool(opts).await;
    let first = FakeDe::start().await;
    first.publish("en", "h1", &fixture("en"), 1).await;
    done(
        syncer(&pool, &first.url(), &first.url(), &["en"])
            .sync()
            .await
            .unwrap(),
    );

    // nova versão do jogo sem o Serration
    let mut export = fixture("en");
    export["ExportUpgrades"]
        .as_array_mut()
        .unwrap()
        .retain(|m| m["name"] != "Serration");
    let second = FakeDe::start().await;
    second.publish("en", "h2", &export, 1).await;
    let report = done(
        syncer(&pool, &second.url(), &second.url(), &["en"])
            .sync()
            .await
            .unwrap(),
    );

    assert_eq!(report.summary.mods_removed, 1);
    let removed: Option<time::OffsetDateTime> =
        sqlx::query_scalar("SELECT removed_at FROM mods WHERE name = 'Serration'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert!(
        removed.is_some(),
        "Serration deve continuar no banco, marcado como removido"
    );
    assert_eq!(
        count(&pool, "SELECT count(*) FROM mods WHERE removed_at IS NULL").await,
        7
    );
}

#[sqlx::test(migrations = false)]
async fn usa_o_content_quando_o_origin_falha(_: PgPoolOptions, opts: PgConnectOptions) {
    let pool = pool(opts).await;
    let origin = MockServer::start().await;
    Mock::given(any())
        .respond_with(ResponseTemplate::new(503))
        .mount(&origin)
        .await;
    let content = FakeDe::start().await;
    content.publish("en", "h1", &fixture("en"), 1).await;

    let report = done(
        syncer(&pool, &origin.uri(), &content.url(), &["en"])
            .sync()
            .await
            .unwrap(),
    );
    assert_eq!(report.summary.mods, 8);
}

#[sqlx::test(migrations = false)]
async fn falha_da_de_fica_registrada(_: PgPoolOptions, opts: PgConnectOptions) {
    let pool = pool(opts).await;
    let down = MockServer::start().await;
    Mock::given(any())
        .respond_with(ResponseTemplate::new(500))
        .mount(&down)
        .await;

    let err = syncer(&pool, &down.uri(), &down.uri(), &["en"])
        .sync()
        .await
        .unwrap_err();
    assert!(format!("{err:#}").contains("500"));
    let (status, error): (String, Option<String>) =
        sqlx::query_as("SELECT status, error FROM sync_runs")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(status, "error");
    assert!(error.unwrap().contains("500"));
}

#[sqlx::test(migrations = false)]
async fn nao_roda_duas_sincronizacoes_ao_mesmo_tempo(_: PgPoolOptions, opts: PgConnectOptions) {
    let pool = pool(opts).await;
    // simula outra instância segurando o lock
    let mut other = pool.acquire().await.unwrap();
    sqlx::query("SELECT pg_advisory_lock($1)")
        .bind(data_warframe::db::SYNC_LOCK_KEY)
        .execute(&mut *other)
        .await
        .unwrap();

    let de = FakeDe::start().await;
    let outcome = syncer(&pool, &de.url(), &de.url(), &["en"])
        .sync()
        .await
        .unwrap();
    assert!(matches!(outcome, SyncOutcome::AlreadyRunning));
}

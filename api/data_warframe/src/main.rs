use std::{net::SocketAddr, sync::Arc};

use anyhow::bail;
use data_warframe::{
    config::Config,
    db,
    de::DeClient,
    http::{self, AppState},
    sync::{SyncOutcome, Syncer},
    wiki::WikiClient,
};
use tower_http::trace::TraceLayer;
use tracing_subscriber::EnvFilter;

const USAGE: &str = "uso: data_warframe [serve | sync]
  serve  (padrão) API HTTP + sincronização periódica
  sync   sincroniza uma vez e termina";

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .with_writer(std::io::stderr) // stdout fica só para a saída do comando (JSON do `sync`)
        .init();

    let mode = std::env::args().nth(1).unwrap_or_else(|| "serve".into());
    if !matches!(mode.as_str(), "serve" | "sync") {
        bail!("comando desconhecido: {mode}\n{USAGE}");
    }

    let config = Config::from_env()?;
    let pool = db::connect(&config.database_url).await?;
    let client = DeClient::new(
        &config.de_origin_url,
        &config.de_content_url,
        &config.user_agent,
    );
    let wiki = config
        .wiki_url
        .as_deref()
        .map(|url| WikiClient::new(url, &config.user_agent));
    let syncer = Arc::new(
        Syncer::new(pool.clone(), client, &config.locales)
            .with_drops(config.drops_url.clone())
            .with_wiki(wiki),
    );

    if mode == "sync" {
        match syncer.sync().await? {
            SyncOutcome::Done(report) => println!("{}", serde_json::to_string_pretty(&report)?),
            SyncOutcome::AlreadyRunning => bail!("outra sincronização já está em andamento"),
        }
        return Ok(());
    }

    // sincronização periódica
    let scheduler = {
        let (syncer, interval, on_start) =
            (syncer.clone(), config.sync_interval, config.sync_on_start);
        tokio::spawn(async move {
            let mut ticker = tokio::time::interval(interval);
            ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
            if !on_start {
                ticker.tick().await; // pula a execução imediata
            }
            loop {
                ticker.tick().await;
                match syncer.sync().await {
                    Ok(SyncOutcome::AlreadyRunning) => {
                        tracing::info!("sincronização já em andamento, pulando")
                    }
                    Ok(SyncOutcome::Done(_)) => {}
                    Err(e) => tracing::error!(error = %format!("{e:#}"), "sincronização falhou"),
                }
            }
        })
    };

    let app = http::router(AppState {
        pool,
        syncer,
        admin_token: config.admin_token.clone(),
    })
    .layer(TraceLayer::new_for_http());
    let addr = SocketAddr::from(([0, 0, 0, 0], config.port));
    let listener = tokio::net::TcpListener::bind(addr).await?;
    tracing::info!(
        "data_warframe ouvindo em http://{addr} (sincroniza a cada {:?})",
        config.sync_interval
    );
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown())
        .await?;
    scheduler.abort();
    Ok(())
}

async fn shutdown() {
    let ctrl_c = async { tokio::signal::ctrl_c().await.ok() };
    #[cfg(unix)]
    let term = async {
        tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("sinal SIGTERM")
            .recv()
            .await
    };
    #[cfg(not(unix))]
    let term = std::future::pending::<()>();
    tokio::select! { _ = ctrl_c => {}, _ = term => {} }
    tracing::info!("encerrando");
}

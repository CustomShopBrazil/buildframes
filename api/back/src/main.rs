use std::{net::SocketAddr, sync::Arc};

use buildsframe_api::{
    catalog::Catalog,
    config::Config,
    db,
    mail::SmtpMailer,
    routes::{self, AppState},
};
use tower_http::trace::TraceLayer;
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let config = Config::from_env()?;
    let state = AppState {
        pool: db::connect(&config.database_url).await?,
        catalog: Arc::new(Catalog::new(&config.data_warframe_url)),
        mailer: Arc::new(SmtpMailer::new(&config.smtp)?),
        public_url: config.public_url.clone().into(),
    };
    // sem CORS: o site chama a API pela mesma origem (proxy do Vite em dev, nginx em produção),
    // e o cookie da sessão não deve valer para outros sites
    let app = routes::router(state).layer(TraceLayer::new_for_http());

    let addr = SocketAddr::from(([0, 0, 0, 0], config.port));
    let listener = tokio::net::TcpListener::bind(addr).await?;
    tracing::info!(data_warframe = %config.data_warframe_url, "API ouvindo em http://{addr}");
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            tokio::signal::ctrl_c().await.ok();
        })
        .await?;
    Ok(())
}

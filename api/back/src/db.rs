//! Postgres do back: schema próprio `app` (o schema `warframe` é do data_warframe).

use std::str::FromStr;

use sqlx::{
    PgPool,
    postgres::{PgConnectOptions, PgPoolOptions},
};

pub async fn connect(url: &str) -> anyhow::Result<PgPool> {
    connect_with(PgConnectOptions::from_str(url)?).await
}

pub async fn connect_with(opts: PgConnectOptions) -> anyhow::Result<PgPool> {
    let pool = PgPoolOptions::new()
        .max_connections(5)
        .connect_with(opts.options([("search_path", "app")]))
        .await?;
    sqlx::query("CREATE SCHEMA IF NOT EXISTS app")
        .execute(&pool)
        .await?;
    // Num rollback o banco pode ter migrações mais novas que esta versão: sobe mesmo assim.
    let mut migrator = sqlx::migrate!("./migrations");
    migrator.set_ignore_missing(true);
    migrator.run(&pool).await?;
    Ok(pool)
}

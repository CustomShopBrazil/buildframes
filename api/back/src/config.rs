//! Configuração por variáveis de ambiente.

#[derive(Debug, Clone)]
pub struct Config {
    pub port: u16,
    pub database_url: String,
    pub data_warframe_url: String,
}

impl Config {
    pub fn from_env() -> anyhow::Result<Self> {
        let var = |k: &str| std::env::var(k).ok().filter(|v| !v.is_empty());
        Ok(Self {
            port: var("API_PORT").and_then(|p| p.parse().ok()).unwrap_or(8080),
            database_url: var("DATABASE_URL")
                .ok_or_else(|| anyhow::anyhow!("DATABASE_URL não definida"))?,
            data_warframe_url: var("DATA_WARFRAME_URL")
                .unwrap_or_else(|| "http://localhost:8081".into()),
        })
    }
}

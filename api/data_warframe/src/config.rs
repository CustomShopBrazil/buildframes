//! Configuração lida das variáveis de ambiente (ver docs/variaveis-de-ambiente.md).

use std::time::Duration;

use anyhow::{Context, bail};

#[derive(Debug, Clone)]
pub struct Config {
    pub port: u16,
    pub database_url: String,
    pub locales: Vec<String>,
    pub sync_interval: Duration,
    pub sync_on_start: bool,
    pub admin_token: Option<String>,
    pub de_origin_url: String,
    pub de_content_url: String,
    pub user_agent: String,
}

fn var(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|v| !v.trim().is_empty())
}

/// `90s`, `15m`, `3h`, `1d`
pub fn parse_duration(s: &str) -> anyhow::Result<Duration> {
    let s = s.trim();
    let (num, unit) = s.split_at(s.find(|c: char| !c.is_ascii_digit()).unwrap_or(s.len()));
    let n: u64 = num
        .parse()
        .with_context(|| format!("duração inválida: {s}"))?;
    let secs = match unit {
        "s" | "" => n,
        "m" => n * 60,
        "h" => n * 3600,
        "d" => n * 86400,
        _ => bail!("unidade inválida em {s} (use s, m, h ou d)"),
    };
    if secs == 0 {
        bail!("a duração precisa ser maior que zero: {s}");
    }
    Ok(Duration::from_secs(secs))
}

impl Config {
    pub fn from_env() -> anyhow::Result<Self> {
        Ok(Self {
            port: var("DATA_WF_PORT")
                .map(|p| p.parse())
                .transpose()
                .context("DATA_WF_PORT inválida")?
                .unwrap_or(8081),
            database_url: var("DATA_WF_DATABASE_URL")
                .context("DATA_WF_DATABASE_URL não definida")?,
            locales: var("DATA_WF_LOCALES")
                .unwrap_or_else(|| "en,pt".into())
                .split(',')
                .map(|l| l.trim().to_lowercase())
                .filter(|l| !l.is_empty())
                .collect(),
            sync_interval: parse_duration(
                &var("DATA_WF_SYNC_INTERVAL").unwrap_or_else(|| "3h".into()),
            )?,
            sync_on_start: var("DATA_WF_SYNC_ON_START").is_none_or(|v| v != "false"),
            admin_token: var("DATA_WF_ADMIN_TOKEN"),
            de_origin_url: var("DE_ORIGIN_URL")
                .unwrap_or_else(|| "https://origin.warframe.com".into()),
            de_content_url: var("DE_CONTENT_URL")
                .unwrap_or_else(|| "https://content.warframe.com".into()),
            user_agent: concat!("data-warframe/", env!("CARGO_PKG_VERSION")).into(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn duracoes() {
        assert_eq!(parse_duration("3h").unwrap(), Duration::from_secs(10800));
        assert_eq!(parse_duration("15m").unwrap(), Duration::from_secs(900));
        assert_eq!(parse_duration("90").unwrap(), Duration::from_secs(90));
        assert!(parse_duration("0h").is_err());
        assert!(parse_duration("3 semanas").is_err());
    }
}

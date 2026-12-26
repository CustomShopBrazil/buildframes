//! Configuração por variáveis de ambiente.

#[derive(Debug, Clone)]
pub struct Config {
    pub port: u16,
    pub database_url: String,
    pub data_warframe_url: String,
    /// Endereço do site, usado no link mágico. `https` liga o cookie `Secure`.
    pub public_url: String,
    pub smtp: SmtpConfig,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SmtpTls {
    /// Sem criptografia: só para o Mailpit, na própria máquina.
    None,
    StartTls,
    Tls,
}

#[derive(Debug, Clone)]
pub struct SmtpConfig {
    pub host: String,
    pub port: u16,
    pub tls: SmtpTls,
    pub user: Option<String>,
    pub password: Option<String>,
    /// Remetente, como `Tennos Path <no-reply@exemplo.com>`.
    pub from: String,
}

impl Config {
    pub fn from_env() -> anyhow::Result<Self> {
        Self::from_vars(|k| std::env::var(k).ok())
    }

    pub fn from_vars(get: impl Fn(&str) -> Option<String>) -> anyhow::Result<Self> {
        let var = |k: &str| get(k).filter(|v| !v.is_empty());
        let tls = match var("SMTP_TLS").as_deref().unwrap_or("none") {
            "none" => SmtpTls::None,
            "starttls" => SmtpTls::StartTls,
            "tls" => SmtpTls::Tls,
            other => anyhow::bail!("SMTP_TLS deve ser none, starttls ou tls (veio {other:?})"),
        };
        let smtp = SmtpConfig {
            host: var("SMTP_HOST").unwrap_or_else(|| "localhost".into()),
            port: var("SMTP_PORT")
                .map(|p| p.parse())
                .transpose()
                .map_err(|_| anyhow::anyhow!("SMTP_PORT inválida"))?
                .unwrap_or(1025),
            tls,
            user: var("SMTP_USER"),
            password: var("SMTP_PASSWORD"),
            from: var("MAIL_FROM").unwrap_or_else(|| "Tennos Path <no-reply@localhost>".into()),
        };
        let local = matches!(smtp.host.as_str(), "localhost" | "127.0.0.1" | "::1");
        // senha sem criptografia só passa dentro da própria máquina
        anyhow::ensure!(
            smtp.tls != SmtpTls::None || local || smtp.user.is_none(),
            "SMTP_USER definido com SMTP_TLS=none fora da máquina local: use starttls ou tls"
        );
        let public_url = var("PUBLIC_URL")
            .unwrap_or_else(|| "http://localhost:5173".into())
            .trim_end_matches('/')
            .to_string();
        anyhow::ensure!(
            public_url.starts_with("https://") || public_url.starts_with("http://"),
            "PUBLIC_URL deve começar com http:// ou https://"
        );
        Ok(Self {
            port: var("API_PORT").and_then(|p| p.parse().ok()).unwrap_or(8080),
            database_url: var("DATABASE_URL")
                .ok_or_else(|| anyhow::anyhow!("DATABASE_URL não definida"))?,
            data_warframe_url: var("DATA_WARFRAME_URL")
                .unwrap_or_else(|| "http://localhost:8081".into()),
            public_url,
            smtp,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config(vars: &[(&str, &str)]) -> anyhow::Result<Config> {
        let vars: Vec<(String, String)> = vars
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect();
        Config::from_vars(|k| vars.iter().find(|(n, _)| n == k).map(|(_, v)| v.clone()))
    }

    #[test]
    fn padroes_de_dev() {
        let c = config(&[("DATABASE_URL", "postgres://x")]).unwrap();
        assert_eq!(c.public_url, "http://localhost:5173");
        assert_eq!(
            (c.smtp.host.as_str(), c.smtp.port, c.smtp.tls),
            ("localhost", 1025, SmtpTls::None)
        );
    }

    #[test]
    fn senha_sem_tls_fora_da_maquina_e_recusada() {
        let base = [
            ("DATABASE_URL", "postgres://x"),
            ("SMTP_HOST", "smtp.exemplo.com"),
            ("SMTP_USER", "u"),
        ];
        assert!(config(&base).is_err());
        let mut tls = base.to_vec();
        tls.push(("SMTP_TLS", "starttls"));
        assert_eq!(config(&tls).unwrap().smtp.tls, SmtpTls::StartTls);
    }

    #[test]
    fn valores_invalidos() {
        assert!(config(&[("DATABASE_URL", "x"), ("SMTP_TLS", "ssl")]).is_err());
        assert!(config(&[("DATABASE_URL", "x"), ("PUBLIC_URL", "exemplo.com")]).is_err());
        assert!(config(&[("DATABASE_URL", "x"), ("SMTP_PORT", "abc")]).is_err());
        let c = config(&[
            ("DATABASE_URL", "x"),
            ("PUBLIC_URL", "https://tennospath.com/"),
        ])
        .unwrap();
        assert_eq!(c.public_url, "https://tennospath.com");
    }
}

//! Cliente dos endpoints oficiais da DE (PublicExport).
//!
//! 1. `{origin}/PublicExport/index_{locale}.txt.lzma` → lista `ExportX_{locale}.json!00_<hash>`
//!    (se o origin falhar, tenta o mesmo caminho no `content`)
//! 2. `{content}/PublicExport/Manifest/<arquivo>!00_<hash>` → JSON do export

use std::{io::Cursor, time::Duration};

use serde::de::DeserializeOwned;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum DeError {
    #[error("falha HTTP em {url}: {source}")]
    Http { url: String, source: reqwest::Error },
    #[error("{url} respondeu {status}")]
    Status {
        url: String,
        status: reqwest::StatusCode,
    },
    #[error("índice LZMA inválido: {0}")]
    Lzma(String),
    #[error("JSON inválido em {url}: {source}")]
    Json {
        url: String,
        source: serde_json::Error,
    },
    #[error("export {0} não está no índice")]
    MissingExport(String),
}

/// Uma linha do índice: `ExportUpgrades_en.json!00_<hash>`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct IndexEntry {
    /// `ExportUpgrades_en.json`
    pub file: String,
    /// `ExportUpgrades` (nome sem idioma e extensão)
    pub export: String,
    pub hash: String,
}

impl IndexEntry {
    /// Caminho usado na URL do manifest.
    pub fn path(&self) -> String {
        format!("{}!00_{}", self.file, self.hash)
    }
}

pub fn parse_index(text: &str) -> Vec<IndexEntry> {
    text.lines()
        .filter_map(|line| {
            let (file, hash) = line.trim().split_once("!00_")?;
            let export = file.split(['_', '.']).next()?.to_string();
            (!hash.is_empty()).then(|| IndexEntry {
                file: file.to_string(),
                export,
                hash: hash.to_string(),
            })
        })
        .collect()
}

#[derive(Debug, Clone)]
pub struct DeClient {
    http: reqwest::Client,
    origin: String,
    content: String,
    attempts: u32,
}

impl DeClient {
    pub fn new(origin: &str, content: &str, user_agent: &str) -> Self {
        let http = reqwest::Client::builder()
            .user_agent(user_agent)
            .timeout(Duration::from_secs(60))
            .build()
            .expect("cliente HTTP");
        Self {
            http,
            origin: origin.trim_end_matches('/').to_string(),
            content: content.trim_end_matches('/').to_string(),
            attempts: 3,
        }
    }

    /// URL oficial de uma imagem do `ExportManifest` (`textureLocation`).
    pub fn image_url(&self, texture: &str) -> String {
        format!("{}/PublicExport{}", self.content, texture)
    }

    /// Número de tentativas por download (1 nos testes, para não esperar).
    pub fn with_attempts(mut self, attempts: u32) -> Self {
        self.attempts = attempts.max(1);
        self
    }

    async fn get_bytes(&self, url: &str) -> Result<Vec<u8>, DeError> {
        let mut last = None;
        for attempt in 0..self.attempts {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(500 * 2u64.pow(attempt))).await;
            }
            let result = async {
                let res = self
                    .http
                    .get(url)
                    .send()
                    .await
                    .map_err(|source| DeError::Http {
                        url: url.into(),
                        source,
                    })?;
                let status = res.status();
                if !status.is_success() {
                    return Err(DeError::Status {
                        url: url.into(),
                        status,
                    });
                }
                res.bytes()
                    .await
                    .map(|b| b.to_vec())
                    .map_err(|source| DeError::Http {
                        url: url.into(),
                        source,
                    })
            }
            .await;
            match result {
                Ok(bytes) => return Ok(bytes),
                // 404 não melhora tentando de novo
                Err(DeError::Status { status, .. }) if status == reqwest::StatusCode::NOT_FOUND => {
                    return result;
                }
                Err(e) => {
                    tracing::warn!(url, attempt, error = %e, "falha ao baixar, tentando de novo");
                    last = Some(e);
                }
            }
        }
        Err(last.expect("ao menos uma tentativa"))
    }

    /// Baixa e descompacta o índice de um idioma.
    pub async fn fetch_index(&self, locale: &str) -> Result<Vec<IndexEntry>, DeError> {
        let path = format!("/PublicExport/index_{locale}.txt.lzma");
        let bytes = match self.get_bytes(&format!("{}{path}", self.origin)).await {
            Ok(b) => b,
            Err(e) => {
                tracing::warn!(error = %e, "origin indisponível, usando content (pode estar desatualizado)");
                self.get_bytes(&format!("{}{path}", self.content)).await?
            }
        };
        let mut out = Vec::new();
        lzma_rs::lzma_decompress(&mut Cursor::new(bytes), &mut out)
            .map_err(|e| DeError::Lzma(e.to_string()))?;
        Ok(parse_index(&String::from_utf8_lossy(&out)))
    }

    /// Baixa uma página de texto (a tabela de drops). Segue redirecionamentos.
    pub async fn fetch_text(&self, url: &str) -> Result<String, DeError> {
        let bytes = self.get_bytes(url).await?;
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    }

    /// Baixa um export. Devolve o JSON já desserializado e o texto bruto.
    pub async fn fetch_export<T: DeserializeOwned>(
        &self,
        entry: &IndexEntry,
    ) -> Result<(T, serde_json::Value), DeError> {
        let url = format!("{}/PublicExport/Manifest/{}", self.content, entry.path());
        let bytes = self.get_bytes(&url).await?;
        let text = String::from_utf8_lossy(&bytes);
        let value: serde_json::Value = match serde_json::from_str(&text) {
            Ok(v) => v,
            // A DE às vezes publica caracteres de controle crus dentro das strings
            Err(_) => serde_json::from_str(&sanitize(&text)).map_err(|source| DeError::Json {
                url: url.clone(),
                source,
            })?,
        };
        let typed = serde_json::from_value(value.clone())
            .map_err(|source| DeError::Json { url, source })?;
        Ok((typed, value))
    }
}

/// Troca caracteres de controle crus (inválidos em JSON) por espaço.
fn sanitize(text: &str) -> String {
    text.chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_o_indice() {
        let idx =
            parse_index("ExportUpgrades_en.json!00_abc123\r\nExportManifest.json!00_xyz\n\nlixo\n");
        assert_eq!(idx.len(), 2);
        assert_eq!(
            idx[0],
            IndexEntry {
                file: "ExportUpgrades_en.json".into(),
                export: "ExportUpgrades".into(),
                hash: "abc123".into()
            }
        );
        assert_eq!(idx[0].path(), "ExportUpgrades_en.json!00_abc123");
        assert_eq!(idx[1].export, "ExportManifest");
    }

    #[test]
    fn sanitiza_caracteres_de_controle() {
        let bad = "{\"a\": \"linha1\nlinha2\"}";
        assert!(serde_json::from_str::<serde_json::Value>(bad).is_err());
        assert_eq!(
            serde_json::from_str::<serde_json::Value>(&sanitize(bad)).unwrap()["a"],
            "linha1 linha2"
        );
    }
}

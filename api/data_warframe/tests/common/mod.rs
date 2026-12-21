//! Utilitários dos testes de integração: uma "DE falsa" com wiremock.
#![allow(dead_code)]

use std::io::Cursor;

use data_warframe::{db, de::DeClient, sync::Syncer};
use serde_json::Value;
use sqlx::{PgPool, postgres::PgConnectOptions};
use wiremock::{
    Mock, MockServer, ResponseTemplate,
    matchers::{method, path},
};

pub fn fixture(locale: &str) -> Value {
    let text = match locale {
        "en" => include_str!("../fixtures/ExportUpgrades_en.json"),
        "pt" => include_str!("../fixtures/ExportUpgrades_pt.json"),
        _ => panic!("sem fixture para {locale}"),
    };
    serde_json::from_str(text).unwrap()
}

pub fn lzma(text: &str) -> Vec<u8> {
    let mut out = Vec::new();
    lzma_rs::lzma_compress(&mut Cursor::new(text.as_bytes()), &mut out).unwrap();
    out
}

/// Servidor que responde como a DE: índice LZMA + exports.
pub struct FakeDe {
    pub server: MockServer,
}

impl FakeDe {
    pub async fn start() -> Self {
        Self {
            server: MockServer::start().await,
        }
    }

    pub fn url(&self) -> String {
        self.server.uri()
    }

    /// Publica `ExportUpgrades_<locale>.json` com o hash e conteúdo dados.
    /// `downloads` = quantas vezes o export deve ser baixado (verificado ao final do teste).
    pub async fn publish(&self, locale: &str, hash: &str, export: &Value, downloads: u64) {
        let file = format!("ExportUpgrades_{locale}.json");
        let index = format!(
            "ExportCustoms_{locale}.json!00_outro\r\n{file}!00_{hash}\r\nExportManifest.json!00_m\r\n"
        );
        Mock::given(method("GET"))
            .and(path(format!("/PublicExport/index_{locale}.txt.lzma")))
            .respond_with(ResponseTemplate::new(200).set_body_bytes(lzma(&index)))
            .mount(&self.server)
            .await;
        Mock::given(method("GET"))
            .and(path(format!("/PublicExport/Manifest/{file}!00_{hash}")))
            .respond_with(ResponseTemplate::new(200).set_body_json(export))
            .expect(downloads)
            .mount(&self.server)
            .await;
    }
}

pub async fn pool(opts: PgConnectOptions) -> PgPool {
    db::connect_with(opts).await.expect("conectar e migrar")
}

pub fn syncer(pool: &PgPool, origin: &str, content: &str, locales: &[&str]) -> Syncer {
    let client = DeClient::new(origin, content, "data-warframe-test").with_attempts(1);
    let locales: Vec<String> = locales.iter().map(|l| l.to_string()).collect();
    Syncer::new(pool.clone(), client, &locales)
}

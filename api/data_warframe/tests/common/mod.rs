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
    export_fixture("ExportUpgrades", locale)
}

/// Recorte real de um export da DE (`tests/fixtures/<export>_<locale>.json`).
pub fn export_fixture(export: &str, locale: &str) -> Value {
    let text = match (export, locale) {
        ("ExportUpgrades", "en") => include_str!("../fixtures/ExportUpgrades_en.json"),
        ("ExportUpgrades", "pt") => include_str!("../fixtures/ExportUpgrades_pt.json"),
        ("ExportWarframes", "en") => include_str!("../fixtures/ExportWarframes_en.json"),
        ("ExportWarframes", "pt") => include_str!("../fixtures/ExportWarframes_pt.json"),
        ("ExportWeapons", "en") => include_str!("../fixtures/ExportWeapons_en.json"),
        ("ExportWeapons", "pt") => include_str!("../fixtures/ExportWeapons_pt.json"),
        ("ExportRecipes", _) => include_str!("../fixtures/ExportRecipes_en.json"),
        ("ExportResources", "en") => include_str!("../fixtures/ExportResources_en.json"),
        ("ExportResources", "pt") => include_str!("../fixtures/ExportResources_pt.json"),
        ("ExportManifest", _) => include_str!("../fixtures/ExportManifest.json"),
        _ => panic!("sem fixture para {export}_{locale}"),
    };
    serde_json::from_str(text).unwrap()
}

/// Recorte da tabela de drops oficial, no formato da página real.
pub const DROPTABLES: &str = include_str!("../fixtures/droptables.html");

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

    /// Publica só `ExportUpgrades_<locale>.json` com o hash e conteúdo dados.
    /// `downloads` = quantas vezes o export deve ser baixado (verificado ao final do teste).
    pub async fn publish(&self, locale: &str, hash: &str, export: &Value, downloads: u64) {
        let file = format!("ExportUpgrades_{locale}.json");
        let index = format!("ExportCustoms_{locale}.json!00_outro\r\n{file}!00_{hash}\r\n");
        self.index(locale, &index).await;
        self.file(&file, hash, export, downloads).await;
    }

    /// Publica todos os exports usados (mods, warframes, armas e, no inglês, o manifest de imagens),
    /// com as fixtures reais. Cada um deve ser baixado `downloads` vezes.
    pub async fn publish_all(&self, locale: &str, hash: &str, downloads: u64) {
        let mut index = String::new();
        let mut exports = vec![
            "ExportUpgrades",
            "ExportWarframes",
            "ExportWeapons",
            "ExportResources",
        ];
        if locale == "en" {
            // same content in every language: only this one is read
            exports.push("ExportRecipes");
        }
        for export in exports {
            let file = format!("{export}_{locale}.json");
            index.push_str(&format!("{file}!00_{hash}\r\n"));
            self.file(&file, hash, &export_fixture(export, locale), downloads)
                .await;
        }
        if locale == "en" {
            index.push_str(&format!("ExportManifest.json!00_{hash}\r\n"));
            self.file(
                "ExportManifest.json",
                hash,
                &export_fixture("ExportManifest", ""),
                downloads,
            )
            .await;
        }
        self.index(locale, &index).await;
    }

    /// Serve a tabela de drops em `/droptables`; deve ser baixada `downloads` vezes.
    pub async fn publish_drops(&self, html: &str, downloads: u64) {
        Mock::given(method("GET"))
            .and(path("/droptables"))
            .respond_with(ResponseTemplate::new(200).set_body_string(html))
            .expect(downloads)
            .mount(&self.server)
            .await;
    }

    pub fn drops_url(&self) -> Option<String> {
        Some(format!("{}/droptables", self.url()))
    }

    async fn index(&self, locale: &str, text: &str) {
        Mock::given(method("GET"))
            .and(path(format!("/PublicExport/index_{locale}.txt.lzma")))
            .respond_with(ResponseTemplate::new(200).set_body_bytes(lzma(text)))
            .mount(&self.server)
            .await;
    }

    async fn file(&self, file: &str, hash: &str, body: &Value, downloads: u64) {
        Mock::given(method("GET"))
            .and(path(format!("/PublicExport/Manifest/{file}!00_{hash}")))
            .respond_with(ResponseTemplate::new(200).set_body_json(body))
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

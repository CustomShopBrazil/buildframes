//! Catálogo do jogo (warframes, armas e mods), lido do data_warframe por HTTP.
//!
//! O back não acessa o schema `warframe`: pede ao data_warframe e guarda uma cópia
//! em memória por alguns minutos (os dados mudam só quando a DE publica update).

use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant},
};

use serde::Deserialize;
use serde_json::Value;
use tokio::sync::Mutex;

/// Tempo que a cópia em memória vale.
const TTL: Duration = Duration::from_secs(10 * 60);
/// Cabe o catálogo inteiro numa página (máximo do data_warframe).
const PAGE: usize = 2000;
/// Consultas de drops guardadas em memória (a tabela só muda quando a DE publica).
const MAX_DROP_CACHE: usize = 4000;

/// O que procurar na tabela de drops.
#[derive(Debug, Clone, Copy)]
pub enum DropQuery<'a> {
    /// uniqueName de um warframe, arma ou mod.
    For(&'a str),
    /// Nome exato em inglês, como na tabela (`Axi A1 Relic`).
    Name(&'a str),
}

#[derive(Debug)]
pub enum CatalogError {
    Unavailable(String),
}

impl std::fmt::Display for CatalogError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Unavailable(e) => write!(f, "data_warframe indisponível: {e}"),
        }
    }
}

/// Fotografia do catálogo num idioma.
#[derive(Debug, Default)]
pub struct Snapshot {
    /// Warframes e armas montáveis.
    pub items: Vec<Value>,
    pub mods: Vec<Value>,
}

impl Snapshot {
    pub fn item(&self, unique_name: &str) -> Option<&Value> {
        self.items
            .iter()
            .find(|i| i["unique_name"].as_str() == Some(unique_name))
    }
}

#[derive(Deserialize)]
struct Page {
    items: Vec<Value>,
}

/// Quando a consulta foi feita e a resposta (`None` = item desconhecido).
type CachedDrops = (Instant, Option<Arc<Value>>);

pub struct Catalog {
    http: reqwest::Client,
    base: String,
    cache: Mutex<HashMap<String, (Instant, Arc<Snapshot>)>>,
    drops: Mutex<HashMap<String, CachedDrops>>,
    /// Itens que dão maestria, por idioma.
    mastery: Mutex<HashMap<String, (Instant, Arc<Value>)>>,
}

impl Catalog {
    pub fn new(base: &str) -> Self {
        Self {
            http: reqwest::Client::builder()
                .timeout(Duration::from_secs(30))
                .build()
                .expect("cliente HTTP"),
            base: base.trim_end_matches('/').to_string(),
            cache: Mutex::new(HashMap::new()),
            drops: Mutex::new(HashMap::new()),
            mastery: Mutex::new(HashMap::new()),
        }
    }

    /// Onde o item cai, segundo a tabela oficial. `None` = item desconhecido.
    pub async fn drops(&self, query: DropQuery<'_>) -> Result<Option<Arc<Value>>, CatalogError> {
        let (key, value) = match query {
            DropQuery::For(u) => ("for", u),
            DropQuery::Name(n) => ("name", n),
        };
        let cache_key = format!("{key}={value}");
        if let Some((at, hit)) = self.drops.lock().await.get(&cache_key)
            && at.elapsed() < TTL
        {
            return Ok(hit.clone());
        }
        let url = reqwest::Url::parse_with_params(&format!("{}/drops", self.base), [(key, value)])
            .map_err(|e| CatalogError::Unavailable(e.to_string()))?;
        let res = self
            .http
            .get(url)
            .send()
            .await
            .map_err(|e| CatalogError::Unavailable(e.to_string()))?;
        let found = if res.status() == reqwest::StatusCode::NOT_FOUND {
            None
        } else {
            let body: Value = res
                .error_for_status()
                .map_err(|e| CatalogError::Unavailable(e.to_string()))?
                .json()
                .await
                .map_err(|e| CatalogError::Unavailable(e.to_string()))?;
            Some(Arc::new(body))
        };
        let mut cache = self.drops.lock().await;
        if cache.len() >= MAX_DROP_CACHE {
            cache.clear();
        }
        cache.insert(cache_key, (Instant::now(), found.clone()));
        Ok(found)
    }

    /// Catálogo no idioma pedido (`en`, `pt`...), da memória ou do data_warframe.
    pub async fn snapshot(&self, locale: &str) -> Result<Arc<Snapshot>, CatalogError> {
        let mut cache = self.cache.lock().await;
        if let Some((at, snap)) = cache.get(locale)
            && at.elapsed() < TTL
        {
            return Ok(snap.clone());
        }
        let (items, mods) =
            tokio::try_join!(self.page("items", locale), self.page("mods", locale))?;
        let snap = Arc::new(Snapshot { items, mods });
        // vazio = data_warframe ainda sincronizando pela primeira vez: tenta de novo na próxima
        if !snap.items.is_empty() {
            cache.insert(locale.to_string(), (Instant::now(), snap.clone()));
        }
        Ok(snap)
    }

    /// Tudo que dá maestria, com o update e as regiões de cada item.
    pub async fn mastery(&self, locale: &str) -> Result<Arc<Value>, CatalogError> {
        let locale = clean_locale(locale);
        let mut cache = self.mastery.lock().await;
        if let Some((at, hit)) = cache.get(&locale)
            && at.elapsed() < TTL
        {
            return Ok(hit.clone());
        }
        let url = format!("{}/mastery?locale={locale}", self.base);
        let body: Arc<Value> = Arc::new(self.get(&url).await?);
        // sem itens, updates ou missões = ainda sincronizando: tenta de novo na próxima
        let filled = |k: &str| body[k].as_array().is_some_and(|a| !a.is_empty());
        if filled("items") && filled("updates") && filled("nodes") {
            cache.insert(locale, (Instant::now(), body.clone()));
        }
        Ok(body)
    }

    async fn page(&self, path: &str, locale: &str) -> Result<Vec<Value>, CatalogError> {
        let locale = clean_locale(locale);
        let url = format!("{}/{path}?locale={locale}&limit={PAGE}", self.base);
        let page: Page = self.get(&url).await?;
        Ok(page.items)
    }

    async fn get<T: serde::de::DeserializeOwned>(&self, url: &str) -> Result<T, CatalogError> {
        self.http
            .get(url)
            .send()
            .await
            .and_then(|r| r.error_for_status())
            .map_err(|e| CatalogError::Unavailable(e.to_string()))?
            .json()
            .await
            .map_err(|e| CatalogError::Unavailable(e.to_string()))
    }
}

/// O locale vem da query string e vai para a URL: só letras.
fn clean_locale(locale: &str) -> String {
    locale
        .chars()
        .filter(char::is_ascii_alphabetic)
        .take(5)
        .collect()
}

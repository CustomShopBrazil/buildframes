//! data_warframe: busca os dados oficiais da DE (PublicExport), converte e guarda no Postgres.
pub mod config;
pub mod db;
pub mod de;
pub mod http;
pub mod parse;
pub mod regions;
pub mod sync;
pub mod wiki;
pub mod wiki_data;

-- Versão do parser que processou cada export: quando o parser melhora
-- (PARSER_VERSION em src/db.rs), o export é reprocessado mesmo sem update da DE.
ALTER TABLE export_files ADD COLUMN parser_version integer NOT NULL DEFAULT 0;

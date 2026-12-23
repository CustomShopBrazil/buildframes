-- Schema "warframe": dados oficiais da DE, de posse exclusiva do data_warframe.
-- (o search_path da conexão aponta para ele; ver src/db.rs)

-- Último hash visto de cada export, por idioma: detecta mudança sem baixar o arquivo.
CREATE TABLE export_files (
    export     text        NOT NULL,           -- ExportUpgrades
    locale     text        NOT NULL,           -- en, pt...
    file       text        NOT NULL,           -- ExportUpgrades_en.json
    hash       text        NOT NULL,
    fetched_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (export, locale)
);

-- JSON bruto de cada versão baixada: permite reprocessar e comparar updates do jogo.
CREATE TABLE raw_exports (
    id         bigserial   PRIMARY KEY,
    export     text        NOT NULL,
    locale     text        NOT NULL,
    hash       text        NOT NULL,
    payload    jsonb       NOT NULL,
    fetched_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (export, locale, hash)
);

-- Mods em inglês (idioma base). Nunca são apagados: removed_at marca os que
-- saíram do export, porque builds salvas podem referenciá-los.
CREATE TABLE mods (
    unique_name   text        PRIMARY KEY,
    name          text        NOT NULL,
    description   text,
    mod_type      text,
    compat_name   text,
    polarity      text,
    polarity_code text,
    rarity        text,
    base_drain    integer     NOT NULL,
    fusion_limit  integer     NOT NULL,
    is_exilus     boolean     NOT NULL DEFAULT false,
    is_augment    boolean     NOT NULL DEFAULT false,
    augment_for   text,
    is_riven      boolean     NOT NULL DEFAULT false,
    mod_set       text,
    codex_secret  boolean     NOT NULL DEFAULT false,
    level_stats   jsonb       NOT NULL,          -- texto original por rank
    effects       jsonb       NOT NULL,          -- efeitos convertidos em números
    raw           jsonb       NOT NULL,          -- item exatamente como a DE publicou
    first_seen_at timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    removed_at    timestamptz
);
CREATE INDEX mods_compat_name_idx ON mods (compat_name);
CREATE INDEX mods_mod_type_idx ON mods (mod_type);

-- Traduções (pt, ...): nome, descrição e efeitos no idioma.
CREATE TABLE mod_translations (
    unique_name text  NOT NULL REFERENCES mods (unique_name) ON DELETE CASCADE,
    locale      text  NOT NULL,
    name        text  NOT NULL,
    description text,
    level_stats jsonb NOT NULL,
    effects     jsonb NOT NULL,
    PRIMARY KEY (unique_name, locale)
);

CREATE TABLE mod_sets (
    unique_name  text        PRIMARY KEY,
    num_upgrades integer     NOT NULL,
    stats        jsonb       NOT NULL,
    effects      jsonb       NOT NULL,
    raw          jsonb       NOT NULL,
    updated_at   timestamptz NOT NULL DEFAULT now(),
    removed_at   timestamptz
);

-- Histórico de sincronizações.
CREATE TABLE sync_runs (
    id            bigserial   PRIMARY KEY,
    started_at    timestamptz NOT NULL DEFAULT now(),
    finished_at   timestamptz,
    status        text        NOT NULL CHECK (status IN ('running', 'success', 'error')),
    changed       jsonb       NOT NULL DEFAULT '[]',  -- exports atualizados
    summary       jsonb,                               -- contagens (mods, efeitos por tipo...)
    error         text
);

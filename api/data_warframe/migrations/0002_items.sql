-- Warframes e armas (ExportWarframes / ExportWeapons), no mesmo modelo dos mods:
-- inglês como base, traduções à parte, nunca apagados (removed_at).
CREATE TABLE items (
    unique_name   text        PRIMARY KEY,
    kind          text        NOT NULL CHECK (kind IN ('warframe', 'weapon')),
    category      text        NOT NULL,   -- warframe, primary, secondary, melee, archwing...
    name          text        NOT NULL,
    description   text,
    passive       text,
    mastery_req   integer     NOT NULL DEFAULT 0,
    buildable     boolean     NOT NULL DEFAULT false,
    codex_secret  boolean     NOT NULL DEFAULT false,
    stats         jsonb       NOT NULL,   -- atributos base normalizados
    abilities     jsonb       NOT NULL DEFAULT '[]',
    raw           jsonb       NOT NULL,
    first_seen_at timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    removed_at    timestamptz
);
CREATE INDEX items_kind_category_idx ON items (kind, category);

CREATE TABLE item_translations (
    unique_name text  NOT NULL REFERENCES items (unique_name) ON DELETE CASCADE,
    locale      text  NOT NULL,
    name        text  NOT NULL,
    description text,
    passive     text,
    abilities   jsonb NOT NULL DEFAULT '[]',
    PRIMARY KEY (unique_name, locale)
);

-- Imagens do ExportManifest: URL oficial da DE por uniqueName (mods, warframes, armas...).
CREATE TABLE images (
    unique_name text PRIMARY KEY,
    texture     text NOT NULL,   -- textureLocation como a DE publica
    url         text NOT NULL    -- content.warframe.com/PublicExport + texture
);

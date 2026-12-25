-- Itens que dão maestria, com o update em que saíram (wiki) e as regiões de onde vêm.
ALTER TABLE items DROP CONSTRAINT items_kind_check;
ALTER TABLE items ADD CONSTRAINT items_kind_check CHECK (kind IN ('warframe', 'weapon', 'companion'));
-- XP de maestria no rank máximo. NULL = não dá maestria (armas exaltadas, peças...).
ALTER TABLE items ADD COLUMN mastery_xp integer;

-- Updates do jogo com nome próprio (Module:Version/data da wiki).
CREATE TABLE game_updates (
    id       text PRIMARY KEY,  -- 38.0
    name     text NOT NULL,     -- Warframe: 1999
    number   text NOT NULL,     -- 38
    released text NOT NULL      -- 2024-12-13
);

-- Em que update cada item saiu (Module:Weapons/data, Warframes/data e Companions/data).
CREATE TABLE wiki_releases (
    unique_name text NOT NULL,  -- InternalName da wiki = uniqueName da DE ('' = sem)
    name_key    text NOT NULL,  -- lower(nome): há InternalName ausente ou repetido por engano
    update_id   text NOT NULL REFERENCES game_updates (id) ON DELETE CASCADE,
    PRIMARY KEY (unique_name, name_key)
);
CREATE INDEX wiki_releases_name_idx ON wiki_releases (name_key);

-- De onde vem cada item: calculado da tabela de drops e do texto da wiki.
CREATE TABLE item_regions (
    item_unique_name text NOT NULL REFERENCES items (unique_name) ON DELETE CASCADE,
    region           text NOT NULL,  -- ver src/regions.rs
    PRIMARY KEY (item_unique_name, region)
);

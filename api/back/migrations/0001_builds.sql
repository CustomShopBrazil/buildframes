-- Schema "app": dados do próprio BuildsFrame (o catálogo do jogo vem do data_warframe por HTTP).
CREATE TABLE builds (
    id               uuid        PRIMARY KEY,
    name             text        NOT NULL,
    item_unique_name text        NOT NULL,   -- warframe/arma (uniqueName da DE)
    item_name        text        NOT NULL,   -- cópia para listar sem consultar o catálogo
    item_category    text        NOT NULL,   -- warframe, primary, secondary, melee
    data             jsonb       NOT NULL,   -- slots, mods, ranks, polaridades, potencializador
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX builds_item_idx ON builds (item_unique_name);
CREATE INDEX builds_updated_idx ON builds (updated_at DESC);

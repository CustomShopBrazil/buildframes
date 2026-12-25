-- Tabela de drops oficial da DE (https://www.warframe.com/droptables).
-- É trocada inteira a cada versão nova da página.
CREATE TABLE drops (
    id            bigserial PRIMARY KEY,
    section       text NOT NULL,             -- missionRewards, relicRewards, modByAvatar...
    source        text NOT NULL,             -- missão, relíquia, inimigo ou bounty
    detail        text,                      -- rotação, estágio ou refinamento
    item          text NOT NULL,             -- nome do item como a DE escreve (inglês)
    item_key      text NOT NULL,             -- lower(item), para buscar
    rarity        text,
    chance        double precision NOT NULL, -- % do item quando a fonte dá drop
    source_chance double precision           -- % de a fonte dar drop (inimigos)
);

CREATE INDEX drops_item_key_idx ON drops (item_key text_pattern_ops);

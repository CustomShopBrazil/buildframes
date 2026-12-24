-- Como conseguir as armas que não estão na tabela de drops da DE, segundo a
-- WARFRAME Wiki oficial (texto em inglês, licença CC BY-NC-SA 3.0).
CREATE TABLE wiki_acquisition (
    item_unique_name text PRIMARY KEY REFERENCES items (unique_name) ON DELETE CASCADE,
    title            text NOT NULL,        -- título da página na wiki
    url              text NOT NULL,        -- endereço da página (para dar o crédito)
    revid            bigint NOT NULL,      -- revisão lida (só relê quando muda)
    paragraphs       text[] NOT NULL,      -- vazio: a página não tem seção de aquisição
    fetched_at       timestamptz NOT NULL DEFAULT now()
);

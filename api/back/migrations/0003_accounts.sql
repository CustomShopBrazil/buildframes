-- Contas do Tennos Path (nunca a conta Warframe): entrar por link mágico no e-mail e
-- guardar o progresso para ver em qualquer dispositivo.
CREATE TABLE accounts (
    id            bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email         text        NOT NULL UNIQUE,   -- já em minúsculas
    created_at    timestamptz NOT NULL DEFAULT now(),
    last_login_at timestamptz NOT NULL DEFAULT now()
);

-- Link mágico: só o hash SHA-256 do token fica no banco. Vale uma vez e por pouco tempo.
CREATE TABLE login_tokens (
    token_hash bytea       PRIMARY KEY,
    email      text        NOT NULL,
    ip         text,                  -- X-Real-IP do nginx, para limitar pedidos
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
);
CREATE INDEX login_tokens_email_idx ON login_tokens (email, created_at);
CREATE INDEX login_tokens_ip_idx ON login_tokens (ip, created_at);

-- Sessão do navegador (cookie HttpOnly). Também só o hash.
CREATE TABLE sessions (
    token_hash   bytea       PRIMARY KEY,
    account_id   bigint      NOT NULL REFERENCES accounts ON DELETE CASCADE,
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    expires_at   timestamptz NOT NULL
);
CREATE INDEX sessions_account_idx ON sessions (account_id);

-- O mesmo JSON que o site guarda no localStorage. `revision` evita que um dispositivo
-- sobrescreva o que outro salvou sem ter visto.
CREATE TABLE progress (
    account_id bigint      PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,
    data       jsonb       NOT NULL,
    revision   bigint      NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

# Environment variables

Reference for every environment variable in the system: who reads it, what it is for and
what to set in each environment.

## Where the values come from

| Environment | Source |
|---|---|
| Development | The `[env]` section of `mise.toml`, loaded automatically by mise (`mise run ...`, shims or `mise activate`), plus the root `.env`, if it exists. |
| Production / staging | The deploy platform: orchestrator secrets, hosting service variables, `.env` on the server etc. For this project's production, see [deploy.md](deploy.md). |

The [`.env-example`](../.env-example) file in the root lists every variable, grouped by
service, with development values. It is the starting point for the secrets of each
environment.

### Overriding values in development

`mise.toml` already has defaults that work with no configuration. To change one on your
machine only (another port, a real API key...), create a `.env` in the root:

```bash
cp .env-example .env   # then delete the lines you don't want to change
```

mise reads this file through the `_.file = ".env"` line, which is **at the end** of
`[env]`. The order defines the priority:

1. Values from the `[env]` of `mise.toml` (project defaults)
2. The root `.env`, which **overrides** the ones above

Details:

- `.env` is optional. Without it, mise uses only the defaults, with no error.
- `.env` is in `.gitignore`: it is the place for personal values and secrets.
- Docker Compose also reads the root `.env` automatically, so the `POSTGRES_*` variables
  stay consistent even when you run `docker compose` outside mise.
- **Variables that depend on each other must change together.** E.g. when you change
  `POSTGRES_PORT` to `5433`, also change the port in `DATABASE_URL`.
- After creating or editing `.env`, check the result with `mise env`.

**Keep the three in sync:** when you create, rename or remove a variable, update
`mise.toml`, `.env-example` and this page.

Column legend:

- **Secret:** the value is sensitive. Keep it in a secrets manager, never in git or in the image.
- **Required:** the system does not work without it. If it is not required, the *Default*
  column shows the value used when it is not set.

## Front: `app/web`

| Variable | Required | Default | Secret | Read in |
|---|---|---|---|---|
| `API_PROXY_TARGET` | No | `http://localhost:8080` | No | `vite.config.ts` |

### `API_PROXY_TARGET`

The back address the Vite development server forwards `/api/*` requests to.

- **Development only.** In production the front is a static build (`npm run build`,
  `dist/` folder) with no Vite server. There, nginx forwards `/api` to the back
  (`app/web/nginx.conf`).
- The front always calls the API through a relative path (`/api/...`). That is why there
  is no API URL variable in the build.

> **Careful, for the future:** variables prefixed with `VITE_` are read by the front **at
> build time** and end up in the JavaScript sent to the browser. They become image *build
> args*, not runtime variables, and can **never** hold secrets.

## Back: `api/back`

| Variable | Required | Default | Secret | Read in |
|---|---|---|---|---|
| `API_PORT` | No | `8080` | No | `src/config.rs` |
| `RUST_LOG` | No | `info` | No | `src/main.rs` |
| `DATABASE_URL` | **Yes** | — | **Yes** | `src/config.rs` |
| `DATA_WARFRAME_URL` | No | `http://localhost:8081` | No | `src/config.rs` |
| `PUBLIC_URL` | In production | `http://localhost:5173` | No | `src/config.rs` |
| `SMTP_HOST` | In production | `localhost` | No | `src/config.rs` |
| `SMTP_PORT` | No | `1025` | No | `src/config.rs` |
| `SMTP_TLS` | In production | `none` | No | `src/config.rs` |
| `SMTP_USER` | Depends on the provider | — | No | `src/config.rs` |
| `SMTP_PASSWORD` | Depends on the provider | — | **Yes** | `src/config.rs` |
| `MAIL_FROM` | In production | `Tennos Path <no-reply@localhost>` | No | `src/config.rs` |

### `API_PORT`

TCP port the API listens on. The server always listens on `0.0.0.0` (all interfaces),
which already works inside containers.

### `RUST_LOG`

The back's log filter, in the
[`tracing_subscriber::EnvFilter`](https://docs.rs/tracing-subscriber/latest/tracing_subscriber/filter/struct.EnvFilter.html)
syntax.

| Example | Effect |
|---|---|
| `info` | `info` logs or more severe from everything (recommended in production) |
| `info,buildsframe_api=debug,data_warframe=debug` | Also `debug` logs from the services' own code (default in development) |
| `warn` | Only warnings and errors |

### `DATABASE_URL`

Postgres connection URL, as `postgres://USER:PASSWORD@HOST:PORT/DATABASE`.

- The back uses the **`app`** schema, created on startup by the migrations in
  `api/back/migrations/`. It holds the Tennos Path accounts, their sessions and their
  saved progress.
- In development it points to the Postgres in `docker-compose.yml`.
- In production, to the managed database or the database server. **It contains the
  password: treat it as a secret.** If the provider requires TLS, add `?sslmode=require`.

### `PUBLIC_URL`

The site's public address, without a trailing `/`. The sign-in email links to
`PUBLIC_URL/login?token=...`, and an `https://` address turns on the session cookie's
`Secure` flag. In development it is the Vite server (`http://localhost:5173`). In
production the deploy writes `https://<DEPLOY_DOMAIN>` to the server's `.env`.

### `SMTP_HOST` / `SMTP_PORT` / `SMTP_TLS` / `SMTP_USER` / `SMTP_PASSWORD`

SMTP server that sends the sign-in link.

- In development they point to **Mailpit** (`localhost:1025`, `SMTP_TLS=none`), which
  captures the emails without really delivering them. They show up at
  http://localhost:8025.
- In production they point to the email provider (Resend, Brevo, Amazon SES...), with
  `SMTP_TLS=starttls` (usually port 587) or `tls` (usually 465). **`SMTP_PASSWORD` is a
  secret.**
- `SMTP_TLS=none` with a user outside `localhost` is refused on startup, so the password
  never travels unencrypted.
- Without a working SMTP the site still runs: only asking for the link fails, with `502`.

### `MAIL_FROM`

Sender of the emails, as `Tennos Path <no-reply@your-domain>`. The domain must be one the
email provider has verified (SPF/DKIM), or the messages land in spam.

### `DATA_WARFRAME_URL`

Address of [data_warframe](data-warframe.md), where the back reads the game data over
HTTP. In development it is `http://localhost:8081`. In production, the service's internal
address (e.g. `http://data-warframe:8081`), which does not need to be exposed to the
internet.

## data_warframe: `api/data_warframe`

The service that fetches DE's official data. See [data-warframe.md](data-warframe.md).
All of them are read in `src/config.rs`. `RUST_LOG` also applies to it.

| Variable | Required | Default | Secret |
|---|---|---|---|
| `DATA_WF_PORT` | No | `8081` | No |
| `DATA_WF_DATABASE_URL` | **Yes** | — | **Yes** |
| `DATA_WF_LOCALES` | No | `en,pt` | No |
| `DATA_WF_SYNC_INTERVAL` | No | `3h` | No |
| `DATA_WF_SYNC_ON_START` | No | `true` | No |
| `DATA_WF_ADMIN_TOKEN` | No (recommended in production) | — | **Yes** |
| `DATA_WF_DROPS_URL` | No | `https://www.warframe.com/droptables` | No |
| `DATA_WF_WIKI_URL` | No | `https://wiki.warframe.com` | No |
| `DE_ORIGIN_URL` | No | `https://origin.warframe.com` | No |
| `DE_CONTENT_URL` | No | `https://content.warframe.com` | No |

### `DATA_WF_DATABASE_URL`

Postgres connection, in the same format as `DATABASE_URL`. The service creates and uses
the **`warframe`** schema (`search_path=warframe`), so it can point to the same database
as the back with no conflict. In production, prefer a dedicated user with permission only
on that schema.

### `DATA_WF_LOCALES`

Synced languages, separated by commas, using DE's codes: `en`, `pt`, `de`, `es`, `fr`,
`it`, `ja`, `ko`, `pl`, `ru`, `tc`, `th`, `tr`, `uk`, `zh`. `en` is always included,
because the numbers and keys are based on it.

### `DATA_WF_SYNC_INTERVAL` / `DATA_WF_SYNC_ON_START`

How often the service checks whether DE published new data, with an `s`, `m`, `h` or `d`
suffix (e.g. `30m`). Each check downloads only the index (~0.5 KB) and the drop table page
(~4.6 MB, see `DATA_WF_DROPS_URL`). Exports are only downloaded when they change, and
drops are only rewritten when the page changes. With `DATA_WF_SYNC_ON_START=false`, the
first check waits a full interval, which is useful for a fast start in development when
the database already has the data.

### `DATA_WF_DROPS_URL`

DE's official drop table page. The default address redirects to the current version, on
DE's own CDN. When set and empty, the service does not sync drops, and the site says that
no item is in the table. Only change it in tests.

### `DATA_WF_WIKI_URL`

Address of the official WARFRAME Wiki. It provides how to get the items that are not in
the drop table, the update of each item and the star chart (see
[data-warframe.md](data-warframe.md)). When set and empty, the service does not query the
wiki, and the site shows only the generic explanation. The text is CC BY-NC-SA 3.0, which
means non-commercial: turn it off if the project becomes commercial.

### `DATA_WF_ADMIN_TOKEN`

When set, `POST /sync` requires `Authorization: Bearer <token>`. When empty, anyone who
can reach the service can start a sync. That is acceptable in development, but set the
token in production.

### `DE_ORIGIN_URL` / `DE_CONTENT_URL`

DE's official endpoints. Do not change them in production. They exist so tests can point
to a fake DE.

## Infrastructure: `docker-compose.yml`

Used by the Postgres container in development. In production they only matter if the
database also runs in a container. With a managed database, the back's `DATABASE_URL` is
enough.

| Variable | Required | Default | Secret | Read in |
|---|---|---|---|---|
| `POSTGRES_USER` | No | `buildsframe` | No | `docker-compose.yml` |
| `POSTGRES_PASSWORD` | No | `buildsframe` | **Yes** | `docker-compose.yml` |
| `POSTGRES_DB` | No | `buildsframe` | No | `docker-compose.yml` |
| `POSTGRES_PORT` | No | `5432` | No | `docker-compose.yml` |

- `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB` create the user and the database
  **only the first time** the `postgres-data` volume is initialized. To change them later
  in development, recreate the volume with `mise run infra:reset` (it deletes the data).
- `POSTGRES_PORT` is the port published on the host. Change it if 5432 is already in use,
  and change the port in `DATABASE_URL` with it.
- The values must match the back's `DATABASE_URL`.

## Tool-only variables (they don't go in `.env-example`)

Defined in `mise.toml` or `scripts/dev.sh`, but not part of the system itself:

| Variable | What for |
|---|---|
| `COMPOSE_PROJECT_NAME` | Docker Compose project name (prefix of the containers and volumes) |
| `CARGO_TERM_COLOR`, `FORCE_COLOR` | Keep the colors in the prefixed output of `mise run dev` |

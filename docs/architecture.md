# Architecture

## Overview

Tennos Path is a monorepo with the front end and the back-end services split into
folders at the root.

In development, **the application code runs directly on your machine** (`cargo` and
`npm`), and **Docker only holds the infrastructure** the application depends on
(database, test email server). `mise` defines the tool versions, the environment
variables and the everyday tasks.

```mermaid
flowchart LR
    subgraph local["Local machine"]
        web["web<br/>React + Vite<br/>(app/web) :5173"]
        back["back<br/>Rust + Axum<br/>(api/back) :8080"]
        data["data_warframe<br/>Rust + Axum<br/>(api/data_warframe) :8081"]
    end
    de["DE PublicExport<br/>(origin/content.warframe.com)"]
    subgraph docker["Docker"]
        pg[("Postgres<br/>:5432")]
        mail["Mailpit<br/>SMTP :1025 / UI :8025"]
    end
    browser[Browser] -->|:5173| web
    web -->|"/api/* (Vite proxy)"| back
    back --> pg
    back -->|SMTP| mail
    back -.->|"HTTP (game data)"| data
    data -->|"warframe schema"| pg
    data -->|"index + exports"| de
    browser -.->|":8025 (read emails)"| mail
```

The browser only talks to Vite. Every call to `/api/*` is forwarded to the back by the
Vite proxy. This way the front does not need to know the API address, and there are no
CORS problems in development.

**data_warframe** fetches the official game data from DE and stores it in the Postgres
`warframe` schema. The other services read that data **through its HTTP API**, never
straight from the database: each service owns its data.

The **back** reads the catalog (warframes, weapons, mods and drops) from data_warframe
over HTTP and serves it to the front. It also holds the optional **accounts** in the
Postgres `app` schema: signing in by an emailed magic link (Mailpit in development) and
keeping the player's progress the same on every device.

Production is described in [deploy.md](deploy.md).

## Folder layout

| Folder | Content |
|---|---|
| `api/` | Back-end services. Each service is an independent subfolder with its own `Cargo.toml`. |
| `api/back/` | Main API, in Rust with Axum. |
| `api/data_warframe/` | Microservice that fetches and normalizes DE's official data (see [data-warframe.md](data-warframe.md)). |
| `app/` | Front-end applications. |
| `app/web/` | React + TypeScript SPA, served by Vite. |
| `deploy/` | Production: compose file, deploy script and nginx template (see [deploy.md](deploy.md)). |
| `docs/` | Documentation (architecture, decisions, guides). |
| `scripts/` | Scripts called by the `mise.toml` tasks. `scripts/qa/` has the quality ones (see [quality.md](quality.md)). |
| `.github/` | GitHub Actions pipelines (CI, Audit, Coverage, Deploy) and the shared `setup` action. |
| `refs/` | Local references for AI assistants. Its content stays out of git (see below). |

`api/` sits at the root to hold future microservices side by side with `back` (e.g.
`api/accounts/`, `api/catalog/`).

### The `refs/` folder

Reference material for **AI assistants** (Claude Code, Cursor etc.) to read while they
work on the project. Examples:

- library and API documentation (Axum, sqlx, Warframe's public API...);
- game data (lists of mods, warframes, damage formulas);
- build examples, screenshots, PDFs, notes.

Rules:

- **The content is not versioned.** The root `.gitignore` ignores `refs/*`, except
  `refs/.gitkeep`, which keeps the folder in the repository. Each person fills their own
  `refs/` locally.
- **It is not project documentation.** Decisions and knowledge about the system go to
  `docs/`, which is versioned.
- **Do not store secrets** (tokens, production `.env`): even out of git, an AI assistant
  can read and repeat that content.

### `.gitignore` files

| File | Ignores |
|---|---|
| `.gitignore` (root) | `.env` (local overrides and secrets) and the content of `refs/` |
| `app/web/.gitignore` | `node_modules/`, `dist/`, `*.tsbuildinfo`, Vite cache, logs |
| `api/back/.gitignore`, `api/data_warframe/.gitignore` | `target/` (cargo output) |

Each project takes care of its own artifacts. A new service in `api/` must bring its own
`.gitignore`.

## Components

### Front end: `app/web`

- **Stack:** React 19, TypeScript, Vite, React Router, Rajdhani and Inter fonts
  (`@fontsource`, no CDN).
- **Screens:**

  | Route | Screen |
  |---|---|
  | `/` | Landing page, with a demo. Anyone who has marked something goes straight to `/arsenal` |
  | `/about` | The same landing page, without the redirect |
  | `/mastery` | How to earn mastery, summarized from the wiki, and where to mark each thing |
  | `/arsenal` | Arsenal: what the player owns and has mastered, the XP and matching MR, and where each item drops |
  | `/planets` | Planets: missions and Junctions by planet, on the normal star chart and on the Steel Path (`?v=steel`), and Intrinsics (`?v=intrinsics`) |
  | `/regions` | By region: everything that gives mastery in each region (`?g=tau`) |
  | `/updates` | By update: everything that gives mastery in each update (`?g=38`) |
  | `/item?u=<uniqueName>` | Item: image, base stats, where to get it, damage by type or abilities, and the wiki link |

- **Menu:** Mastery (with Arsenal and Planets in its submenu), By region and By update, in
  `src/components/Nav.tsx`. `/mods` left the site and redirects to `/mastery`; the back's
  `/api/mods` and `/api/arsenal` routes are still there. Mods that players had already
  marked stay in their saved progress.
- **Footer:** every page shows the fan project notice and the GitHub link (`src/App.tsx`).
  - **Feedback:** `src/components/Feedback.tsx` opens a dialog to report a problem or
    suggest something. It leads to GitHub's new issue page, already filled in: the player
    confirms there, with their own account. The site sends nothing itself and needs no
    token. GitHub takes no images through a link, so the images added in the dialog are
    copied to the clipboard and the player pastes them there (`src/lib/images.ts`).
- **Mastery:** designed for people coming back to the game.
  - **Marking:** each item has the "Owned" and "Mastered" buttons. The filters show what
    is left. Venari and Laika come with their warframes, so owning Khora or Brysko marks
    them as owned too. Mastering is separate, since each one ranks up on its own.
  - **Progress bars:** in Arsenal, By region and By update, gold is what is mastered and
    blue is what is owned but not mastered. The number counts only mastered items, and
    hovering a row shows both counts (`src/components/GroupButton.tsx`).
  - **XP and MR:** each item's XP comes from the service (`mastery_xp`). The total
    includes the star chart, the Steel Path and Intrinsics (`src/lib/starChart.ts`), and
    `src/lib/mastery.ts` converts it to the matching MR. When players fill in their MR,
    items that need a higher one are flagged.
  - **Where to get it:** `src/components/Drops.tsx` groups the drops by part and merges
    the refinements of each relic. Each part shows its best source, and an arrow opens the
    others. It also warns when a relic is vaulted and shows where it drops. Items with a
    part that no longer drops get a **Vaulted** badge on their image. For items that are not in the table, it shows the acquisition text from the
    official wiki, with credit and the CC BY-NC-SA 3.0 license.
- **Missions without XP:** each planet panel has a short notice naming the missions that
  give no mastery XP, from `NO_XP` in `src/lib/starChart.ts`. It is kept by hand, because
  the service only stores the missions that give XP.
- **Parts:** the side panel of each item lists its blueprint and components
  (`src/components/PartsList.tsx`), with one checkbox each. Checking the last one marks the
  item as owned, and an owned item counts as having them all. Progress only stores the parts
  of unfinished items (`parts`), and those items show as **Farming**, with the count.
  Clicking Owned on an item built from parts opens a dialog with the same list and an
  "I have them all" button (`src/components/PartsDialog.tsx`). A mastered item keeps its list locked, so nobody loses the
  mastery by mistake.
- **Regions and updates:** `src/lib/regions.ts` has the names and order of the regions;
  the ids come from `api/data_warframe/src/regions.rs`. A region that is new in the
  service shows up by its id until it gets a name here.
- **Progress without login:** `src/lib/progress.ts` keeps everything in the browser's
  `localStorage`, under the `tennospath:progress:v1` key. The old
  `buildsframe:progress:v1` key is migrated on the first read. Progress syncs between
  tabs and can be exported and imported as a JSON backup. Without an account, none of it
  goes to the server.
- **Optional account:** `src/lib/account.ts` follows the session and syncs progress with
  the back. The account is never the Warframe one, and the sign-in dialog says so.
  - **Sign in:** *Sign in* at the top asks for an email, and the link leads to `/login`
    (`src/pages/Login.tsx`). That page only signs in on a click, because email scanners
    open links on their own and would use up the token. It also removes the token from
    the address.
  - **Sync:** the server keeps the same JSON as `localStorage`, with a `revision`. With no
    local change since the last sync (`tennospath:sync:v1`), the server's copy replaces
    the local one, so unmarking on one device unmarks on the others. With local changes
    (first sign-in on a browser, or marks made offline) both are joined by
    `mergeProgress`: mastered beats owned, sets are joined, the highest intrinsic rank and
    MR stay. Changes are saved one second later. If another device saved first, the back
    answers `409` with its copy, and the site joins them and tries again.
  - **Privacy:** `/privacy` lists what is stored and how to delete it. *Account → Delete
    account* deletes the email, the stored progress and every session. What is in the
    browser stays.
- **Official wiki:** `src/lib/wiki.ts` builds the
  `https://wiki.warframe.com/w/<English_name>` link, and relics go to the page without
  "Relic" (`Lith_V20`). For that, the back returns the `name_en` of each item and mod.
  The link appears on the cards, in the side panel, on the item page and on each relic.
- **Language:** the EN / PT buttons at the top switch the site's texts and the ones that
  come from DE (names, descriptions, abilities). `src/lib/i18n.ts` keeps the choice in
  `localStorage` (`tennospath:lang`, English by default), and the texts live in the
  component itself, as the Portuguese and English arguments of `t()`. `src/lib/names.ts`
  picks the item name in the current language. With the site in Portuguese, search also
  accepts the English name. Wiki links always use `name_en`.
- `src/lib/stats.ts`: base stats and game texts without DE's markup.
- `src/api.ts` holds the HTTP calls, and `src/types.ts` the response types. Components do
  not use `fetch` directly.
- **Look:** inspired by the game's screens, in `src/index.css`. The catalog screens use
  the full width, with the summary on the left and the lists on the right. The theme is
  dark with golden details.
  - **Logo and icons:** see `app/web/public/brand/README.md`.
  - **Polarity icons:** DE does not publish them in PublicExport, so the repository
    carries the game's icons downloaded from the official WARFRAME Wiki, in
    `app/web/public/polarities/`. See the `README.md` in that folder.
- `vite.config.ts` defines the `/api` → `API_PROXY_TARGET` proxy
  (default `http://localhost:8080`).

### Back end: `api/back`

- **Stack:** Rust (2024 edition), Axum, Tokio, tower-http (trace), tracing,
  `reqwest` (data_warframe), `sqlx` (Postgres, `app` schema), `lettre` (SMTP).
- **No CORS:** the site calls the API from the same origin (the Vite proxy in development,
  nginx in production), so the session cookie only works for the site itself.
- `src/catalog.rs`: fetches warframes, weapons and mods from data_warframe and keeps a
  copy in memory for 10 minutes, per language.
- `src/collection.rs`: the mod collection, with one mod per English name and without the
  beginner, PvP or riven versions.
- `src/routes.rs`: the routes, all under the `/api` prefix. The old editor's `builds`
  table is dropped by the `0002_remove_builds.sql` migration.
- `src/account.rs`: accounts, sessions and the saved progress (`0003_accounts.sql`).
  - **Magic link:** a random 32-byte token, valid once for 15 minutes. The database only
    keeps its SHA-256 hash, and the same goes for sessions.
  - **Session:** an `HttpOnly`, `SameSite=Lax` cookie (`tp_session`, `Path=/api`), `Secure`
    when `PUBLIC_URL` is `https`. It lasts 180 days and renews itself at most once a day
    of use.
  - **Limits:** 3 link requests per email every 15 minutes and 10 per IP every hour (IP
    from nginx's `X-Real-IP`; with no header, as in development, there is no IP limit).
    Progress is at most 1 MiB.
  - **Same answer:** asking for a link answers the same whether the account exists or
    not. The account is created on the first sign-in.
- `src/mail.rs`: sends the link over SMTP (`lettre`). Tests use `MemoryMailer`.
  The email's HTML is `src/templates/login.html`, with the site's look in tables and inline
  styles (email clients ignore modern CSS); the texts in both languages are in `account.rs`.

| Method | Route | Description |
|---|---|---|
| GET | `/api/health` | API status and version |
| GET | `/api/arsenal?category=` | Warframes and weapons (light list, with `max_rank` for mastery XP and `name_en` for the wiki) |
| GET | `/api/items/{unique_name}` | A warframe or weapon, with stats and abilities |
| GET | `/api/mods` | Every collectible mod, one per name (no PvP, beginner or riven mods) |
| GET | `/api/drops?for=<unique_name>` | Where the item (with its parts) or the mod drops, from the official table |
| GET | `/api/drops?name=<name>` | Where something drops, by its English name, such as a relic |
| GET | `/api/mastery` | The items that give mastery, with parts, update and regions, and the star chart missions (`nodes`) |
| POST | `/api/auth/login` | `{email, lang}`: emails the sign-in link (`204`; `429` too many requests; `502` SMTP down) |
| POST | `/api/auth/verify` | `{token}`: exchanges the link's token for the session cookie, returns `{email}` |
| GET | `/api/auth/me` | `{email}` of the session, or `401` |
| POST | `/api/auth/logout` | Ends this session |
| DELETE | `/api/account` | Deletes the account, its progress and every session |
| GET | `/api/progress` | `{data, revision}`; nothing saved yet = `{data: null, revision: 0}` |
| PUT | `/api/progress` | `{data, revision}`: saves if `revision` is still the latest, otherwise `409` with the server's copy |

All catalog routes accept `locale` (default `pt`). If data_warframe is down, they answer
`502`. Drop and mastery queries also stay in memory for 10 minutes.

Logs are controlled by `RUST_LOG` (default in `mise.toml`:
`info,buildsframe_api=debug,data_warframe=debug`).

### Game data: `api/data_warframe`

- **Stack:** Rust, Axum, Tokio, `reqwest` (download), `lzma-rs` (index), `sqlx`
  (Postgres, with migrations).
- **Sources:** DE's official endpoints (PublicExport). It syncs mods
  (`ExportUpgrades`), warframes (`ExportWarframes`), weapons (`ExportWeapons`) and
  companions (`ExportSentinels`) in `en` and `pt`, plus the parts of each item
  (`ExportRecipes`, `ExportResources`), images (`ExportManifest`) and the drop table (`warframe.com/droptables`). The official WARFRAME Wiki fills in what DE does
  not publish: how to get items that do not drop, the update of each item and the star
  chart.
- **Sync:** on startup and every `DATA_WF_SYNC_INTERVAL` (3h). It only downloads an
  export when its hash changes in the index.
- **Effects as numbers:** each effect becomes a template (`+{0}% Damage`) with the numbers
  for each rank and, when recognized, fields such as `stat`, `unit`, `trigger`,
  `duration_s` and `max_stacks`.

| Method | Route | Description |
|---|---|---|
| GET | `/health` | Status and version |
| GET | `/mods` | List of mods with filters (`q`, `type`, `compat`, `locale`...) |
| GET | `/mods/{unique_name}` | One mod |
| GET | `/items` | Warframes, weapons and companions (`kind`, `category`, `q`, `buildable`, `locale`...) |
| GET | `/items/{unique_name}` | One item |
| GET | `/drops?for=` / `?name=` | Where an item, part, mod or relic drops |
| GET | `/mastery` | The items that give mastery, with parts, update and regions, and the star chart missions |
| GET | `/sync/status` | Last sync and hashes |
| POST | `/sync` | Syncs now |

Details, effect format and data model in [data-warframe.md](data-warframe.md).

### Infrastructure: `docker-compose.yml`

| Service | Image | Ports | What for |
|---|---|---|---|
| `postgres` | `postgres:18-alpine` | 5432 | Database. Data persists in the `postgres-data` volume. |
| `mailpit` | `axllent/mailpit:v1.35` | 1025 (SMTP), 8025 (UI) | Captures every email the application sends, without really delivering it. |

Both services have a healthcheck. `docker compose up --wait` only returns when they are
ready, so no service starts before the database.

Postgres is shared in development, but each service uses its **own schema**
(data_warframe uses `warframe`). This way one service's migrations do not get in the way
of another's.

## Development environment

### Tools and variables: `mise.toml`

- `[tools]`: Node 24, Rust 1.100, `watchexec` (restarts the back on save), `cocogitto`
  (validates commit messages), `cargo-audit` and `cargo-llvm-cov` (audit and coverage of
  the Rust services) and `actionlint` (validates the workflows). `mise install` installs
  them all, and CI uses the same versions.
- `[env]`: development defaults (Postgres credentials, `DATABASE_URL`, SMTP, API port,
  `RUST_LOG`). They apply to every task and are also read by `docker-compose.yml`.
- **`.env` in the root (optional, out of git)**: loaded by the `_.file = ".env"` line at
  the end of `[env]`. Its variables **override** the defaults in `mise.toml`. It is where
  each person puts their own settings and secrets. Docker Compose reads this file too.

The reference for every variable, with the order of priority, is in
[environment-variables.md](environment-variables.md).

### The `mise run dev` flow

```mermaid
sequenceDiagram
    actor Dev
    participant script as scripts/dev.sh
    participant docker as docker compose
    participant back as back (cargo)
    participant data as data_warframe (cargo)
    participant web as web (npm)
    Dev->>script: mise run dev
    script->>docker: up -d --wait
    docker-->>script: Postgres and Mailpit ready
    script->>back: watchexec -- cargo run
    script->>data: watchexec -- cargo run
    script->>web: npm install && npm run dev
    Dev->>script: Ctrl+C
    script->>back: stop
    script->>data: stop
    script->>web: stop
    script->>docker: down
```

Details of `scripts/dev.sh`:

- **Isolated processes:** back, data_warframe and front each run in their own process
  group (`setsid`). On shutdown, the script kills the whole group (watchexec, cargo, API
  binary, npm, vite), so nothing is left holding a port.
- **Guaranteed shutdown:** a `trap` stops the processes and runs `docker compose down` on
  Ctrl+C, or when one of the processes ends by itself.
- **Ctrl+C straight from the terminal:** the task has `raw = true` in `mise.toml`, so the
  script gets the signal without going through mise.
- **Prefixed output:** the output of each process shows up with `[back]`, `[data]` or
  `[web]`, keeping its colors.

## Adding a new back-end service

1. Create `api/<name>/` with `Cargo.toml`, `src/` and `.gitignore`, using `api/back`
   (simple) or `api/data_warframe` (with a database, HTTP client and integration tests)
   as a model.
2. Pick a free port and create its variables in the `[env]` of `mise.toml`.
3. Add a `<name>:dev` task to `mise.toml` and a `start <name> <color> api/<name> "..."`
   line to `scripts/dev.sh`.
4. If the front will use the service, add a proxy entry to `app/web/vite.config.ts`.
5. If the service has a database, use its **own schema** in Postgres. If it needs new
   infrastructure (Redis, a queue etc.), add it to `docker-compose.yml`, with a
   healthcheck.
6. Add the service name as a commit scope in `cog.toml`.
7. Nothing to do in the PR pipelines: the scripts in `scripts/qa/` find every folder in
   `api/` that has a `Cargo.toml` and run check, tests, audit and coverage on it.
8. To take it to production, add the service to `deploy.yml`,
   `deploy/docker-compose.prod.yml` and `deploy/deploy.sh` ([deploy.md](deploy.md)).
9. Document its routes in the service's section in this file.

## Next steps

- Accounts: sign in with Discord as a second option to the email link.

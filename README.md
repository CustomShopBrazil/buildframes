# Tennos Path

Help for people coming back to **Warframe**: what is left to master and where to
get each item, using DE's official data.

- **Mastery:** a short page explains the ways to earn mastery and where to mark each one.
- **Arsenal:** everything in the game that gives mastery: warframes, weapons,
  companions, Archwing, Necramechs and modular parts. Players mark what they own and
  what they have mastered, and see what is left, the mastery XP and the matching MR.
- **Parts:** each item has a checklist of its blueprint and components. With some of them
  the item shows as Farming; with all of them, as Owned.
- **Planets and Steel Path:** the missions and Junctions that give mastery, by planet,
  on the normal star chart and on the Steel Path, plus Intrinsics.
- **Regions and updates:** everything that gives mastery in each region (Tau,
  Höllvania, Zariman...) or game update, with what is left in each one.
- **Where to get it:** for each item or part, the missions, relics, bounties and
  enemies from the official drop table, with their chances. It warns when a relic is
  vaulted. For items that are not in the table (Market, Dojo, Baro, Liches...), it
  shows what the official wiki says, with credit.
- **Official wiki:** each item and relic links to its page on the
  [official wiki](https://wiki.warframe.com) for more details.
- **Landing page:** introduces the site, with a demo that already saves progress.
  Anyone who has marked something goes straight to the Arsenal (`/arsenal`); the page
  is still available at `/about`.
- **No login needed:** progress is saved in the browser, and the **Save progress** button
  at the top downloads or imports a JSON copy.
- **Optional account:** signing in with an emailed link (no password, never the Warframe
  account) keeps the progress the same on every device. `/privacy` says what is stored.

> The technical name `buildsframe` is still used in the database, the Docker project
> and the Rust packages, so nobody loses their development data.

- **Front end:** React + TypeScript + Vite (`app/web`), runs locally with `npm`
- **Back end:** Rust + Axum (`api/back`), runs locally with `cargo`
- **Game data:** a Rust microservice (`api/data_warframe`) that syncs DE's official
  data and serves it over HTTP ([docs](docs/data-warframe.md))
- **Development infrastructure:** Postgres and Mailpit in Docker
- **Orchestration:** [mise](https://mise.jdx.dev) (tools, environment variables and tasks)

## Getting started

Requirements: `mise` and `docker` (with the `compose` plugin).

```bash
mise trust      # first time only: trusts the project's mise.toml
mise install    # installs Node, Rust and watchexec at the project's versions
mise run hooks:install  # first time only (needs git init): validates commit messages
mise run dev    # starts the infrastructure and runs back, data_warframe and front
```

`mise run dev`:

1. starts Postgres and Mailpit in Docker **in the background** and waits until they are healthy;
2. runs the back and data_warframe (`cargo run`, restarting on save) and the front (`npm run dev`) in your terminal, with output prefixed by `[back]`, `[data]` and `[web]`;
3. on **Ctrl+C**, stops the processes and takes the containers down.

| Service | Address |
|---|---|
| Site | http://localhost:5173 |
| API | http://localhost:8080/api/health |
| data_warframe | http://localhost:8081/health |
| Mailpit (captured emails) | http://localhost:8025 |
| Mailpit SMTP | `localhost:1025` |
| Postgres | `postgres://buildsframe:buildsframe@localhost:5432/buildsframe` |

## mise tasks

| Command | What it does |
|---|---|
| `mise run dev` | Infrastructure + back + front; Ctrl+C stops everything |
| `mise run back:dev` | Runs only the back (needs the infrastructure up) |
| `mise run data:dev` | Runs only data_warframe (needs the infrastructure up) |
| `mise run data:sync` | Syncs DE's data now and prints the summary |
| `mise run web:dev` | Runs only the front |
| `mise run infra:up` | Starts Postgres and Mailpit in the background |
| `mise run infra:down` | Takes the infrastructure down (database data is kept) |
| `mise run infra:reset` | Takes the infrastructure down and **deletes** the database data |
| `mise run infra:logs` | Follows the infrastructure logs |
| `mise run db:psql` | Opens `psql` on the development database |
| `mise run hooks:install` | Installs the git hook that validates commit messages |
| `mise run check` | `cargo fmt` + `clippy` on the Rust services and the front's production build |
| `mise run tests` | Tests for the Rust services and the front; lists the ones that failed |
| `mise run audit` | Vulnerable dependencies in the Rust services and the front (fails from high up) |
| `mise run test:coverage` | Test coverage for the Rust services and the front |
| `mise run ci:lint` | Validates the GitHub Actions workflows |

## Environment variables

The development defaults (`DATABASE_URL`, `SMTP_HOST`, `API_PORT`...) live in the
`[env]` section of `mise.toml` and apply to every task. **You don't need to configure
anything to run the project.**

To change a value on your machine only, create a **`.env` in the root**. Its variables
**override** the ones in `mise.toml`:

```bash
cp .env-example .env   # keep only the lines you want to change
mise env               # shows the values mise is using
```

- `.env` is optional and stays out of git: it is the place for personal values and secrets.
- Never change `mise.toml` for a setting that is only yours: use `.env`.
- Related variables change together (e.g. `POSTGRES_PORT` and the port in `DATABASE_URL`).

The full list, also used to set up other environments, is in
[`.env-example`](.env-example) and in
[docs/environment-variables.md](docs/environment-variables.md).

## Structure

```
buildsframe/
├── api/            # back-end services
│   ├── back/       # main API (Rust/Axum)
│   └── data_warframe/ # DE's official data (Rust)
├── app/            # front-end applications
│   └── web/        # React SPA
├── deploy/         # production: compose, deploy script and nginx template
├── docs/           # project documentation
├── refs/           # local references for AI assistants (out of git)
├── scripts/        # scripts used by the mise tasks
│   └── qa/         # tests, audit, coverage and PR comments
├── .github/        # GitHub Actions pipelines
├── .env-example         # every variable in the system (copy to .env to override)
├── cog.toml             # allowed commit scopes
├── CONTRIBUTING.md      # commit convention and contribution rules
├── LICENSE              # MIT license
├── docker-compose.yml   # infrastructure only: Postgres and Mailpit
└── mise.toml
```

## Quality and pipelines

PRs to `master` and `stage` run three pipelines on GitHub Actions, and each one posts
its result on the PR:

| Pipeline | Local equivalent | What it does |
|---|---|---|
| **CI** | `mise run check` + `mise run tests` | fmt, lint, build and tests for the Rust services and the front |
| **Audit** | `mise run audit` | `npm audit` + `cargo audit`; fails on high or critical risk |
| **Coverage** | `mise run test:coverage` | test coverage for the Rust services and the front |

Details in [docs/quality.md](docs/quality.md).

Each merge to `master` publishes the site to production through the **Deploy** pipeline
([docs/deploy.md](docs/deploy.md)).

## Commits

The project uses [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/):

```
<type>(<scope>): <description>

feat(back): add drops route
fix(web): fix warframes table
docs: document SMTP variables
```

- **Types:** `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`
- **Scopes:** `web`, `back`, `data-warframe`, `infra`, `docs`, `deps` (defined in [`cog.toml`](cog.toml))
- **Validation:** a git hook (`mise run hooks:install`) rejects commits that break the convention.

Full rules and examples in [CONTRIBUTING.md](CONTRIBUTING.md).

## The `refs/` folder

A local folder for **references that AI assistants (Claude Code, Cursor etc.) should be
able to read**: library documentation, game data, build examples, screenshots, PDFs.
Its content **does not go to git**; only the folder exists in the repository (through
`refs/.gitkeep`). Details in [docs/architecture.md](docs/architecture.md#the-refs-folder).

## Documentation

- [Architecture](docs/architecture.md)
- [Environment variables](docs/environment-variables.md)
- [data_warframe: DE's official data](docs/data-warframe.md)
- [Quality: tests, audit and coverage](docs/quality.md)
- [Production deploy](docs/deploy.md)
- [How to contribute](CONTRIBUTING.md)

## License

Distributed under the [MIT](LICENSE) license.

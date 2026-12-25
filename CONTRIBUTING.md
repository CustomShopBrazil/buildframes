# Contributing to Tennos Path

Documentation, commit messages and pull requests are written in **English**.

## Setup

See the [README](README.md#getting-started) to run the project. After cloning, install
the git hook that validates commit messages:

```bash
mise install            # includes cocogitto, used by the hook
mise run hooks:install  # creates .git/hooks/commit-msg
```

The hook lives in `.git/hooks/`, which is not versioned. That is why **each person
needs to run `mise run hooks:install` once** in their clone.

## Commit messages: Conventional Commits

The project follows the
[Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/)
specification. Commits that break the convention are **rejected by the hook**.

### Format

```
<type>(<scope>): <description>

[optional body]

[optional footer(s)]
```

- **type**: required, from the list below.
- **scope**: optional but recommended. It must be one of the allowed scopes.
- **description**: short, imperative and in English, starting with a lowercase letter
  and with no final period. E.g. `add drops route`.

### Types

| Type | When to use |
|---|---|
| `feat` | New feature |
| `fix` | Bug fix |
| `docs` | Documentation only |
| `style` | Formatting, with no behavior change |
| `refactor` | Code change that neither fixes a bug nor adds a feature |
| `perf` | Performance improvement |
| `test` | Adds or fixes tests |
| `build` | Build system or dependencies (Cargo, npm) |
| `ci` | CI/CD pipelines |
| `chore` | Maintenance that does not fit the other categories |
| `revert` | Reverts an earlier commit |

### Scopes

The allowed scopes are in [`cog.toml`](cog.toml), one per area of the repository:

| Scope | Area |
|---|---|
| `web` | `app/web` (front) |
| `back` | `api/back` (API) |
| `data-warframe` | `api/data_warframe` (DE's official data) |
| `infra` | `docker-compose.yml`, `mise.toml`, `scripts/`, `.github/`, `deploy/` |
| `docs` | `docs/`, `README.md`, `CONTRIBUTING.md` |
| `deps` | Dependency updates |

When you create a new service (e.g. `api/catalog`), add its scope to `cog.toml` in the
same PR. If a commit touches several areas, leave the scope out or, better, split it
into smaller commits.

### Breaking changes

Use `!` after the type/scope and/or the `BREAKING CHANGE:` footer:

```
feat(back)!: rename health field to hp in /api/warframes

BREAKING CHANGE: clients must read `hp` instead of `health`.
```

### Examples

```
feat(back): add GET /api/drops route
fix(web): fix warframes table sorting
docs: document SMTP variables
build(deps): update axum to 0.8.10
refactor(back): extract warframes routes to their own module
chore(infra): update postgres image to 18.8
```

Messages to avoid:

```
added stuff              # no type: rejected
feat(api): add route     # the "api" scope is not in cog.toml: rejected
feat: Add route.         # uppercase and final period: accepted, but bad style
```

> The hook validates the **format**, the **type** and the **scope**. Uppercase letters
> and a final period in the description are not blocked automatically.

### Validate without committing

```bash
cog verify "feat(back): add drops route"
```

Merges (`Merge branch ...`) and `fixup!`/`squash!` commits are skipped by the
validation.

## Before opening a PR

Run locally what the pipelines will run:

```bash
mise run check   # fmt, lint and build
mise run tests   # back and front tests
mise run audit   # vulnerable dependencies
```

PRs to `master` and `stage` go through the **CI**, **Audit** and **Coverage**
pipelines, and each one posts its result on the PR. New code should come with tests.
See [docs/quality.md](docs/quality.md).

## Environment variables

- `mise.toml` only holds the **project defaults**, the same for everyone.
- For a setting that is only yours (another port, a real API key...), create a
  **`.env` in the root** from `.env-example`. Its variables **override** the ones in
  `mise.toml`, and the file never goes to git.
- Don't commit changes to `mise.toml` that only make sense on your machine.

Details in [docs/environment-variables.md](docs/environment-variables.md).

## Documentation

- Changed the architecture, folders or development flow: update
  [`docs/architecture.md`](docs/architecture.md).
- Created, renamed or removed an environment variable: update `mise.toml`,
  `.env-example` and [`docs/environment-variables.md`](docs/environment-variables.md).

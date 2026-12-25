# Quality: tests, audit and coverage

The project has a set of quality checks. They all run **in your terminal**, as mise
tasks, and **on GitHub Actions**, with the results posted on the PR. The terminal and
CI use the same scripts (`scripts/qa/`), so the result is the same in both places.

| What | Local | Pipeline | Blocks the PR when |
|---|---|---|---|
| Formatting, lint and build | `mise run check` | CI | `cargo fmt`, `clippy` or the front build fail |
| Automated tests | `mise run tests` | CI | a test fails or the suite does not compile |
| Dependency audit | `mise run audit` | Audit | there is a **high** or **critical** vulnerability |
| Test coverage | `mise run test:coverage` | Coverage | tests fail while coverage is measured |

## Local tasks

### `mise run check`

Runs `cargo fmt --check` and `cargo clippy --all-targets -D warnings` on each Rust
service and the front's production build (`tsc -b && vite build`). At the end, it shows
which checks failed.

### `mise run tests`

Runs `cargo test` (on each Rust service) and `vitest run` (front). At the end, it prints
a summary with the passed and failed counts for each project, **the tests that failed**
and the start of each error message.

If a suite does not even compile, the summary says it did not run, with the compiler
output above it.

To run the tests of a single project, use the tools directly: `cargo test` in
`api/<service>`, or `npm test` / `npm run test:watch` in `app/web`.

**Postgres in the tests:** the integration tests of `api/data_warframe` use a real
Postgres, with a temporary database per test, created and deleted by `#[sqlx::test]`.
That is why `mise run tests` and `mise run test:coverage` start Postgres first, through
the `infra:db` task. CI does the same, with the same `docker-compose.yml`.

**Rust services:** the scripts find every folder in `api/` that has a `Cargo.toml`. A
new service joins check, tests, audit and coverage with no configuration.

### `mise run audit`

Looks for known vulnerabilities in the dependencies:

| Project | Tool | Database |
|---|---|---|
| front | `npm audit` | GitHub Advisory Database |
| Rust services | [`cargo audit`](https://github.com/rustsec/rustsec/tree/main/cargo-audit) (Rust's "npm audit") | [RustSec](https://rustsec.org) |

It lists **every** package at risk (severity, advisory link and how to fix it), but only
**fails** from `AUDIT_LEVEL` up, which is `high` by default. So `low` and `moderate`
show up in the report but do not block.

```bash
mise run audit                        # fails from high up (default)
AUDIT_LEVEL=moderate mise run audit   # stricter
```

- **Severity in Rust:** RustSec does not provide a severity, only the CVSS vector. The
  script calculates the CVSS v3 score from it and uses the same ranges as npm:
  `critical` ≥ 9, `high` ≥ 7, `moderate` ≥ 4, `low` > 0.
- **`unknown` also blocks:** it is an advisory with no CVSS score. Without a score,
  there is no way to be sure the risk is low.
- **`cargo audit` warnings:** crates that are `unmaintained`, `unsound` or `yanked` show
  up as warnings and do not block.
- **Accepting a risk on purpose** (e.g. no fix available and no impact on the project):
  in the back, add the ID to `api/back/.cargo/audit.toml`:

  ```toml
  [advisories]
  ignore = ["RUSTSEC-0000-0000"] # reason and date of the decision
  ```

  `npm audit` has no exception list. In the front, update the dependency or use
  `overrides` in `package.json`.

### `mise run test:coverage`

Measures test coverage with `cargo llvm-cov` (Rust services) and `vitest --coverage` with
the v8 provider (front). It shows lines, functions and branches per project.

- The PR report also has coverage **per file**.
- Colors: 🟢 ≥ 80%, 🟡 ≥ 50%, 🔴 < 50%. There is no minimum coverage yet: it is only
  reported.
- Rust's `llvm-tools-preview` component, which `cargo llvm-cov` needs, is installed
  automatically on the first run.
- In the front, `src/main.tsx` (it only mounts React on the page) and the test files are
  left out of the measurement (`app/web/vitest.config.ts`).

## Pipelines (GitHub Actions)

They live in `.github/workflows/`. The ones below are **PR pipelines** and run on:

- **pull requests** to `master` and `stage`: when the PR is opened and on each push to its branch;
- demand, from the *Actions* tab (`workflow_dispatch`).

They **do not run on merge** or on a direct push to `master`/`stage`. Code that reaches
those branches has already gone through them in the PR. What happens after the merge is
up to the [deploy pipeline](deploy.md).

| Workflow | File | What it runs |
|---|---|---|
| CI | `ci.yml` | `mise run check` + `mise run tests` |
| Audit | `audit.yml` | `mise run audit`. It also runs **every Monday**, because new vulnerabilities appear without any code change. |
| Coverage | `coverage.yml` | `mise run test:coverage` |

### PR comments

Each workflow keeps **one comment** on the PR with its report: result tables and the
details of each failure in expandable blocks. On each new push the comment is
**edited**, not duplicated. The footer shows the commit and the link to the run.

On runs without a PR (manual or the weekly audit), the report appears in the run
summary, in the *Actions* tab.

### How it works inside

```mermaid
flowchart LR
    pr[Pull request] --> setup["setup<br/>(mise-action + caches + npm ci)"]
    setup --> task["mise run &lt;task&gt;<br/>REPORT_FILE=report.md"]
    task --> md[report.md]
    md --> comment["scripts/qa/pr-comment.sh<br/>creates/edits the comment"]
    md --> summary[Run summary]
```

- **`.github/actions/setup`:** an action shared by the workflows. It installs the tools
  at the versions in `mise.toml` (through `jdx/mise-action`), restores the cargo and npm
  caches and runs `npm ci`.
- **`REPORT_FILE`:** when this variable is set, the scripts in `scripts/qa/` also write
  a markdown report, on top of the terminal output. That is what goes to the PR.
- **Job result:** the steps run with `continue-on-error`, so the comment is posted even
  on failure. A last step marks the job as failed when any step failed, and the PR gets
  a red check.
- **PRs from forks:** the token is not allowed to comment. The comment step fails
  without failing the job, and the result stays in the run summary.

### Branch rules ("Basic" ruleset)

What stops a failing PR from being merged is GitHub's **"Basic" ruleset**
(*Settings → Rules → Rulesets*), applied to `master` and `stage`:

| Rule | Effect |
|---|---|
| Require a pull request | Nobody pushes directly: everything goes through a PR. **No approval is required**: the status checks are the gate. |
| Require status checks | The CI, Audit and Coverage jobs must pass. |
| Block deletion | The branch cannot be deleted. |
| Block force push | History cannot be rewritten. |
| Code quality / code coverage | GitHub's native rules (Code Quality and coverage). No limit is set today. |

**When you rename a job** (the `name:` under `jobs:` in the workflows), also update the
required status checks in the ruleset. Otherwise GitHub keeps waiting for a check that
never arrives, and every PR is blocked.

### Validate the workflows locally

```bash
mise run ci:lint   # actionlint on .github/workflows/
```

## Files

| File | Role |
|---|---|
| `scripts/qa/lib.mjs` | Utilities: running commands, colors, markdown generation |
| `scripts/qa/check.mjs` | `mise run check` |
| `scripts/qa/tests.mjs` | `mise run tests` |
| `scripts/qa/audit.mjs` | `mise run audit` (includes the CVSS v3 score calculation) |
| `scripts/qa/coverage.mjs` | `mise run test:coverage` |
| `scripts/qa/pr-comment.sh` | Creates/edits the PR comment (CI only) |
| `.github/actions/setup/action.yml` | Environment setup in CI |
| `.github/workflows/*.yml` | The PR pipelines and the deploy |
| `app/web/vitest.config.ts` | Front test and coverage configuration |

The scripts are written in Node, with no external dependencies. Node is already one of
the project's tools, and reading the JSON from `npm audit`, `cargo audit`, Vitest and
`llvm-cov` is more reliable in Node than in bash.

## Writing tests

- **Back:** tests in the module itself (`#[cfg(test)] mod tests`). To test routes, build
  the `router()` and call it with `tower::ServiceExt::oneshot`, with no need to start a
  server. Example in `api/back/tests/api.rs`.
- **Services with a database or external HTTP:** integration tests in `tests/`, with
  `#[sqlx::test]` for the database and `wiremock` for the external service. Example in
  `api/data_warframe/tests/` (`common/mod.rs` sets up the fake DE).
- **Front:** `*.test.ts(x)` files next to the code, with Vitest and Testing Library. To
  fake the API, use `mockFetch` from `src/test/fetch.ts`. Examples in
  `src/pages/pages.test.tsx` and `src/api.test.ts`. Tests read the Portuguese texts:
  `src/test/setup.ts` sets that language, although the site defaults to English.

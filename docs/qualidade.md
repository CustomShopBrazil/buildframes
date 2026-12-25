# Qualidade: testes, auditoria e cobertura

O projeto tem três verificações de qualidade. Todas rodam **no seu terminal**,
por tarefas do mise, e **no GitHub Actions**, com os resultados comentados no PR.
Terminal e CI usam os mesmos scripts (`scripts/qa/`), então o resultado é o mesmo
nos dois lugares.

| O que | Local | Pipeline | Bloqueia o PR quando |
|---|---|---|---|
| Formatação, lint e build | `mise run check` | CI | `cargo fmt`, `clippy` ou o build do front falham |
| Testes automatizados | `mise run tests` | CI | algum teste falha ou a suíte não compila |
| Auditoria de dependências | `mise run audit` | Audit | há vulnerabilidade **high** ou **critical** |
| Cobertura de testes | `mise run test:coverage` | Coverage | os testes falham durante a medição |

## Tarefas locais

### `mise run check`

Roda `cargo fmt --check` e `cargo clippy --all-targets -D warnings` em cada
serviço Rust e o
build de produção do front (`tsc -b && vite build`). No fim, mostra quais
verificações falharam.

### `mise run tests`

Roda `cargo test` (em cada serviço Rust) e `vitest run` (front) e, no fim,
mostra um resumo
com **os testes que falharam** e o começo da mensagem de erro de cada um:

```
==> Resumo dos testes
  ✗ back 2 passaram, 1 falharam
      ✗ routes::tests::health_retorna_ok_e_versao
          assertion `left == right` failed
  ✓ web  4 passaram, 0 falharam

Falhas em: back
```

Se uma suíte nem compila, ela aparece como "não rodou", com a saída do
compilador acima.

Para rodar os testes de um projeto só, use as ferramentas direto:
`cargo test` em `api/<serviço>`, ou `npm test` / `npm run test:watch` em `app/web`.

**Postgres nos testes:** os testes de integração do `api/data_warframe` usam um
Postgres real, com um banco temporário por teste, criado e apagado pelo
`#[sqlx::test]`. Por isso `mise run tests` e `mise run test:coverage` sobem o
Postgres antes, pela tarefa `infra:db`. No CI acontece o mesmo, com o mesmo
`docker-compose.yml`.

**Serviços Rust:** os scripts encontram sozinhos toda pasta de `api/` com
`Cargo.toml`. Um serviço novo entra em check, tests, audit e coverage sem
nenhuma configuração.

### `mise run audit`

Procura vulnerabilidades conhecidas nas dependências:

| Projeto | Ferramenta | Base de dados |
|---|---|---|
| front | `npm audit` | GitHub Advisory Database |
| back | [`cargo audit`](https://github.com/rustsec/rustsec/tree/main/cargo-audit) (o "npm audit" do Rust) | [RustSec](https://rustsec.org) |

Lista **todos** os pacotes com risco (severidade, link do advisory e como
corrigir), mas só **falha** a partir de `AUDIT_LEVEL`, que por padrão é `high`.
Ou seja: `low` e `moderate` aparecem no relatório, mas não bloqueiam.

```bash
mise run audit                        # bloqueia a partir de high (padrão)
AUDIT_LEVEL=moderate mise run audit   # mais rígido
```

- **Severidade no Rust:** o RustSec não traz a severidade pronta, só o vetor
  CVSS. O script calcula a nota CVSS v3 a partir dele e usa as mesmas faixas do
  npm: `critical` ≥ 9, `high` ≥ 7, `moderate` ≥ 4, `low` > 0.
- **`unknown` também bloqueia:** é um advisory sem nota CVSS. Sem nota, não dá
  para garantir que o risco é baixo.
- **Avisos do `cargo audit`:** crates sem manutenção (`unmaintained`), com
  código inseguro (`unsound`) ou versões removidas (`yanked`) aparecem como
  avisos e não bloqueiam.
- **Aceitar um risco conscientemente** (ex.: sem correção disponível e sem
  impacto no projeto): no back, adicione o ID em `api/back/.cargo/audit.toml`:

  ```toml
  [advisories]
  ignore = ["RUSTSEC-0000-0000"] # motivo e data da decisão
  ```

  O `npm audit` não tem lista de exceções. Para o front, atualize a dependência
  ou use `overrides` no `package.json`.

### `mise run test:coverage`

Mede a cobertura de testes com `cargo llvm-cov` (back) e `vitest --coverage`
com o provider v8 (front). Mostra linhas, funções e branches por projeto:

```
==> Resumo da cobertura
  projeto Linhas      Funções     Branches
  back    81.6%       76.5%       —
  web     100.0%      100.0%      100.0%
```

- O relatório do PR também traz a cobertura **por arquivo**.
- Cores: 🟢 ≥ 80%, 🟡 ≥ 50%, 🔴 < 50%. Ainda não existe cobertura mínima
  obrigatória: a cobertura só é informada.
- O componente `llvm-tools-preview` do Rust, de que o `cargo llvm-cov`
  precisa, é instalado automaticamente na primeira execução.
- No front, `src/main.tsx` (só monta o React na página) e os arquivos de teste
  ficam fora da medição (`app/web/vitest.config.ts`).

## Pipelines (GitHub Actions)

Ficam em `.github/workflows/` e são **pipelines de PR**. Rodam em:

- **pull requests** para `master` e `stage`: ao abrir o PR e a cada push na branch dele;
- manualmente, pela aba *Actions* (`workflow_dispatch`).

Elas **não rodam no merge** nem em push direto em `master`/`stage`. O código
que chega nessas branches já passou por elas no PR. O que acontece depois do
merge fica para a [pipeline de deploy](deploy.md).

| Workflow | Arquivo | O que roda |
|---|---|---|
| CI | `ci.yml` | `mise run check` + `mise run tests` |
| Audit | `audit.yml` | `mise run audit`. Roda também **toda segunda-feira**, porque vulnerabilidades novas surgem sem mudança no código. |
| Coverage | `coverage.yml` | `mise run test:coverage` |

### Comentários no PR

Cada workflow mantém **um comentário** no PR com o seu relatório: tabelas de
resultado e detalhes de cada falha em blocos expansíveis. A cada novo push o
comentário é **editado**, não duplicado. O rodapé mostra o commit e o link da
execução.

Em execuções sem PR (manual ou a auditoria semanal), o relatório aparece no
resumo da execução, na aba *Actions*.

### Como funciona por dentro

```mermaid
flowchart LR
    pr[Pull request] --> setup["setup<br/>(mise-action + caches + npm ci)"]
    setup --> task["mise run &lt;tarefa&gt;<br/>REPORT_FILE=relatorio.md"]
    task --> md[relatorio.md]
    md --> comment["scripts/qa/pr-comment.sh<br/>cria/edita o comentário"]
    md --> summary[Resumo da execução]
```

- **`.github/actions/setup`:** action compartilhada pelos três workflows. Ela
  instala as ferramentas nas versões do `mise.toml` (via `jdx/mise-action`),
  restaura os caches do cargo e do npm e roda `npm ci`.
- **`REPORT_FILE`:** quando essa variável está definida, os scripts de
  `scripts/qa/` também escrevem um relatório em markdown, além da saída no
  terminal. Isso é o que vai para o PR.
- **Resultado do job:** as etapas rodam com `continue-on-error`, para o
  comentário ser publicado mesmo com falha. Um último passo marca o job como
  falho quando alguma etapa falhou, e assim o PR fica com o check vermelho.
- **PRs vindos de forks:** o token não tem permissão para comentar. O passo de
  comentário falha sem derrubar o job, e o resultado continua no resumo da
  execução.

### Regras das branches (ruleset "Basic")

Quem impede o merge de um PR com falha é o **ruleset "Basic"** do GitHub
(*Settings → Rules → Rulesets*), aplicado a `master` e `stage`:

| Regra | Efeito |
|---|---|
| Exigir pull request | Ninguém faz push direto: tudo entra por PR. **Não exige aprovação**: a trava são os status checks. |
| Exigir status checks | Os checks `Verificações e testes`, `Auditoria de dependências` e `Cobertura de testes` precisam passar. |
| Bloquear exclusão | A branch não pode ser apagada. |
| Bloquear force push | O histórico não pode ser reescrito. |
| Code quality / code coverage | Regras nativas do GitHub (Code Quality e cobertura). Hoje sem limite configurado. |

**Ao renomear um job** (o `name:` dentro de `jobs:` nos workflows), atualize
também os status checks exigidos no ruleset. Senão o GitHub fica esperando um
check que nunca chega, e todo PR fica bloqueado.

### Validar os workflows localmente

```bash
mise run ci:lint   # actionlint em .github/workflows/
```

## Arquivos

| Arquivo | Papel |
|---|---|
| `scripts/qa/lib.mjs` | Utilitários: executar comandos, cores, geração de markdown |
| `scripts/qa/check.mjs` | `mise run check` |
| `scripts/qa/tests.mjs` | `mise run tests` |
| `scripts/qa/audit.mjs` | `mise run audit` (inclui o cálculo da nota CVSS v3) |
| `scripts/qa/coverage.mjs` | `mise run test:coverage` |
| `scripts/qa/pr-comment.sh` | Cria/edita o comentário do PR (usado só no CI) |
| `.github/actions/setup/action.yml` | Preparação do ambiente no CI |
| `.github/workflows/*.yml` | Os três pipelines |
| `app/web/vitest.config.ts` | Configuração de testes e cobertura do front |

Os scripts são em Node, sem dependências externas. O Node já é uma
ferramenta do projeto, e ler o JSON do `npm audit`, do `cargo audit`, do Vitest
e do `llvm-cov` é mais confiável em Node do que em bash.

## Escrevendo testes

- **Back:** testes no próprio módulo (`#[cfg(test)] mod tests`). Para testar
  rotas, monte o `router()` e chame com `tower::ServiceExt::oneshot`, sem
  precisar subir servidor. Exemplo em `api/back/src/routes.rs`.
- **Serviços com banco ou HTTP externo:** testes de integração em `tests/`, com
  `#[sqlx::test]` para o banco e `wiremock` para o serviço externo. Exemplo em
  `api/data_warframe/tests/` (`common/mod.rs` monta a DE falsa).
- **Front:** arquivos `*.test.ts(x)` ao lado do código, com Vitest e Testing
  Library. Para simular a API, use `mockFetch` de `src/test/fetch.ts`. Exemplos
  em `src/App.test.tsx` e `src/api.test.ts`.

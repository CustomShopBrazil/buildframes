# Contribuindo com o BuildsFrame

## Ambiente

Veja o [README](README.md#começando) para subir o projeto. Depois de clonar,
instale o git hook que valida as mensagens de commit:

```bash
mise install            # inclui o cocogitto, usado pelo hook
mise run hooks:install  # cria .git/hooks/commit-msg
```

O hook fica em `.git/hooks/`, que não é versionado. Por isso **cada pessoa
precisa rodar `mise run hooks:install` uma vez** no seu clone.

## Mensagens de commit — Conventional Commits

O projeto segue a especificação
[Conventional Commits 1.0.0](https://www.conventionalcommits.org/pt-br/v1.0.0/).
Commits fora do padrão são **rejeitados pelo hook**.

### Formato

```
<tipo>(<escopo>): <descrição>

[corpo opcional]

[rodapé(s) opcional(is)]
```

- **tipo**: obrigatório, da lista abaixo.
- **escopo**: opcional, mas recomendado. Precisa ser um dos escopos permitidos.
- **descrição**: curta, no imperativo e em português, começando com letra
  minúscula e sem ponto final. Ex.: `adiciona rota de builds`.

### Tipos

| Tipo | Quando usar |
|---|---|
| `feat` | Nova funcionalidade |
| `fix` | Correção de bug |
| `docs` | Somente documentação |
| `style` | Formatação, sem mudança de comportamento |
| `refactor` | Mudança de código que não corrige bug nem adiciona funcionalidade |
| `perf` | Melhoria de desempenho |
| `test` | Adiciona ou corrige testes |
| `build` | Sistema de build ou dependências (Cargo, npm) |
| `ci` | Pipelines de CI/CD |
| `chore` | Tarefas de manutenção que não entram nas outras categorias |
| `revert` | Desfaz um commit anterior |

### Escopos

Os escopos permitidos ficam em [`cog.toml`](cog.toml), um por área do repositório:

| Escopo | Área |
|---|---|
| `web` | `app/web` (front) |
| `back` | `api/back` (API) |
| `data-warframe` | `api/data_warframe` (dados oficiais da DE) |
| `infra` | `docker-compose.yml`, `mise.toml`, `scripts/`, `.github/` |
| `docs` | `docs/`, `README.md`, `CONTRIBUTING.md` |
| `deps` | Atualização de dependências |

Ao criar um novo serviço (ex.: `api/catalogo`), adicione o escopo dele no
`cog.toml` no mesmo PR. Se o commit mexe em várias áreas, omita o escopo ou,
melhor, divida-o em commits menores.

### Mudanças incompatíveis

Use `!` depois do tipo/escopo e/ou o rodapé `BREAKING CHANGE:`:

```
feat(back)!: renomeia campo health para hp em /api/warframes

BREAKING CHANGE: clientes devem ler `hp` em vez de `health`.
```

### Exemplos

```
feat(back): adiciona rota GET /api/builds
fix(web): corrige ordenação da tabela de warframes
docs: documenta variáveis de SMTP
build(deps): atualiza axum para 0.8.10
refactor(back): extrai rotas de warframes para módulo próprio
chore(infra): atualiza imagem do postgres para 18.8
```

Mensagens que o hook rejeita:

```
adicionei coisas              # sem tipo
feat: Adiciona rota.          # maiúscula e ponto final (estilo, revise)
feat(api): adiciona rota      # escopo "api" não está no cog.toml
```

> O hook valida o **formato**, o **tipo** e o **escopo**. Maiúsculas e ponto
> final na descrição não são barrados automaticamente, mas devem ser evitados.

### Validar sem commitar

```bash
cog verify "feat(back): adiciona rota de builds"
```

Merges (`Merge branch ...`) e commits `fixup!`/`squash!` são ignorados pela
validação.

## Antes de abrir um PR

Rode localmente o mesmo que as pipelines vão rodar:

```bash
mise run check   # fmt, lint e build
mise run tests   # testes do back e do front
mise run audit   # dependências vulneráveis
```

PRs para `master` e `stage` passam pelas pipelines **CI**, **Audit** e
**Coverage**, e cada uma comenta o resultado no PR. Código novo deve vir com
testes. Veja [docs/qualidade.md](docs/qualidade.md).

## Variáveis de ambiente

- O `mise.toml` guarda só os **valores padrão do projeto**, iguais para todo mundo.
- Para uma configuração só sua (outra porta, uma chave de API real...), crie um
  **`.env` na raiz** a partir do `.env-example`. As variáveis dele **sobrescrevem**
  as do `mise.toml`, e o arquivo nunca vai para o git.
- Não commite alterações no `mise.toml` que só fazem sentido na sua máquina.

Detalhes em [docs/variaveis-de-ambiente.md](docs/variaveis-de-ambiente.md).

## Documentação

- Mudou arquitetura, pastas ou fluxo de desenvolvimento: atualize
  [`docs/arquitetura.md`](docs/arquitetura.md).
- Criou, renomeou ou removeu variável de ambiente: atualize `mise.toml`,
  `.env-example` e [`docs/variaveis-de-ambiente.md`](docs/variaveis-de-ambiente.md).

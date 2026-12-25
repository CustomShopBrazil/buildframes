# Tennos Path

Ajuda para quem volta a jogar **Warframe**: o que falta mestrar e
onde conseguir cada item, com os dados oficiais da DE.

- **Maestria:** uma página curta explica as formas de ganhar maestria e onde marcar cada uma.
- **Arsenal:** tudo que dá maestria no jogo: warframes, armas, companheiros,
  Archwing, Necramechs e peças modulares. O jogador marca o que tem e o
  que já mestrou e vê o que falta, o XP de maestria e o MR equivalente.
- **Planetas e Steel Path:** as missões e Junções que dão maestria, por planeta, no
  mapa normal e no Steel Path, e os Intrínsecos.
- **Regiões e updates:** tudo que dá maestria em cada região (Tau, Höllvania,
  Zariman...) ou update do jogo, com o que falta em cada um.
- **Onde conseguir:** para cada item ou parte, as missões, relíquias,
  bounties e inimigos da tabela de drops oficial, com as chances. Avisa quando
  uma relíquia está fora de circulação. Para os itens que não estão na tabela
  (Mercado, Dojo, Baro, Liches...), mostra o que a wiki oficial diz, com o
  crédito.
- **Wiki oficial:** cada item e relíquia tem um link para a página dele na
  [wiki oficial](https://wiki.warframe.com), para mais detalhes.
- **Página inicial:** apresenta o site, com uma demonstração que já marca o progresso.
  Quem já marcou algo vai direto para o Arsenal (`/arsenal`); a página continua em `/about`.
- **Sem login:** o progresso fica salvo no navegador, e o botão
  **Salvar progresso**, no topo, baixa ou importa uma cópia em JSON.

> O nome técnico `buildsframe` continua no banco, no projeto do Docker e nos
> pacotes Rust. Isso evita perder os dados de desenvolvimento.

- **Front-end:** React + TypeScript + Vite (`app/web`), roda localmente com `npm`
- **Back-end:** Rust + Axum (`api/back`), roda localmente com `cargo`
- **Dados do jogo:** microsserviço Rust (`api/data_warframe`) que sincroniza os
  dados oficiais da DE e os entrega por HTTP ([docs](docs/data-warframe.md))
- **Infra de desenvolvimento:** Postgres e Mailpit em Docker
- **Orquestração:** [mise](https://mise.jdx.dev) (ferramentas, variáveis de ambiente e tarefas)

## Começando

Pré-requisitos: `mise` e `docker` (com o plugin `compose`).

```bash
mise trust      # só na primeira vez: libera o mise.toml do projeto
mise install    # instala Node, Rust e watchexec nas versões do projeto
mise run hooks:install  # só na primeira vez (requer git init): valida mensagens de commit
mise run dev    # sobe a infra e roda back, data_warframe e front
```

`mise run dev`:

1. sobe Postgres e Mailpit no Docker **em segundo plano** e espera ficarem saudáveis;
2. roda o back e o data_warframe (`cargo run`, reiniciando ao salvar) e o front (`npm run dev`) no seu terminal, com a saída prefixada por `[back]`, `[data]` e `[web]`;
3. no **Ctrl+C**, encerra os processos e derruba os containers.

| Serviço | Endereço |
|---|---|
| Site | http://localhost:5173 |
| API | http://localhost:8080/api/health |
| data_warframe | http://localhost:8081/health |
| Mailpit (e-mails capturados) | http://localhost:8025 |
| Mailpit SMTP | `localhost:1025` |
| Postgres | `postgres://buildsframe:buildsframe@localhost:5432/buildsframe` |

## Tarefas do mise

| Comando | O que faz |
|---|---|
| `mise run dev` | Infra + back + front; Ctrl+C encerra tudo |
| `mise run back:dev` | Roda só o back (requer a infra de pé) |
| `mise run data:dev` | Roda só o data_warframe (requer a infra de pé) |
| `mise run data:sync` | Sincroniza agora os dados da DE e mostra o resumo |
| `mise run web:dev` | Roda só o front |
| `mise run infra:up` | Sobe Postgres e Mailpit em segundo plano |
| `mise run infra:down` | Derruba a infra (os dados do banco ficam) |
| `mise run infra:reset` | Derruba a infra e **apaga** os dados do banco |
| `mise run infra:logs` | Acompanha os logs da infra |
| `mise run db:psql` | Abre o `psql` no banco de desenvolvimento |
| `mise run hooks:install` | Instala o git hook que valida as mensagens de commit |
| `mise run check` | `cargo fmt` + `clippy` nos serviços Rust e build de produção do front |
| `mise run tests` | Testes dos serviços Rust e do front; lista os que falharam |
| `mise run audit` | Dependências vulneráveis dos serviços Rust e do front (bloqueia a partir de high) |
| `mise run test:coverage` | Cobertura de testes dos serviços Rust e do front |
| `mise run ci:lint` | Valida os workflows do GitHub Actions |

## Variáveis de ambiente

Os valores padrão de desenvolvimento (`DATABASE_URL`, `SMTP_HOST`, `API_PORT`...) ficam
na seção `[env]` do `mise.toml` e valem para todas as tarefas. **Não precisa configurar
nada para rodar o projeto.**

Para mudar algum valor só na sua máquina, crie um **`.env` na raiz**. As variáveis dele
**sobrescrevem** as do `mise.toml`:

```bash
cp .env-example .env   # mantenha só as linhas que quer mudar
mise env               # confere os valores que o mise está usando
```

- O `.env` é opcional e fica fora do git: é o lugar para valores pessoais e segredos.
- Nunca altere o `mise.toml` para uma configuração só sua: use o `.env`.
- Variáveis ligadas mudam juntas (ex.: `POSTGRES_PORT` e a porta no `DATABASE_URL`).

A lista completa, também usada para montar outros ambientes, está no
[`.env-example`](.env-example) e em [docs/variaveis-de-ambiente.md](docs/variaveis-de-ambiente.md).

## Estrutura

```
buildsframe/
├── api/            # serviços de back-end
│   ├── back/       # API principal (Rust/Axum)
│   └── data_warframe/ # dados oficiais da DE (Rust)
├── app/            # aplicações de front-end
│   └── web/        # SPA em React
├── deploy/         # produção: compose, script de deploy e modelo do nginx
├── docs/           # documentação do projeto
├── refs/           # referências locais para a IA (fora do git)
├── scripts/        # scripts usados pelas tarefas do mise
│   └── qa/         # testes, auditoria, cobertura e comentários no PR
├── .github/        # pipelines do GitHub Actions
├── .env-example         # todas as variáveis do sistema (copie para .env para sobrescrever)
├── cog.toml             # escopos permitidos nos commits
├── CONTRIBUTING.md      # padrão de commits e regras de contribuição
├── LICENSE              # licença MIT
├── docker-compose.yml   # só infra: Postgres e Mailpit
└── mise.toml
```

## Qualidade e pipelines

PRs para `master` e `stage` rodam três pipelines no GitHub Actions, e cada uma
comenta o resultado no PR:

| Pipeline | Equivalente local | O que faz |
|---|---|---|
| **CI** | `mise run check` + `mise run tests` | fmt, lint, build e testes dos serviços Rust e do front |
| **Audit** | `mise run audit` | `npm audit` + `cargo audit`; falha com risco high ou critical |
| **Coverage** | `mise run test:coverage` | cobertura de testes dos serviços Rust e do front |

Detalhes em [docs/qualidade.md](docs/qualidade.md).

Cada merge na `master` publica o site em produção pela pipeline **Deploy**
([docs/deploy.md](docs/deploy.md)).

## Commits

O projeto usa [Conventional Commits](https://www.conventionalcommits.org/pt-br/v1.0.0/):

```
<tipo>(<escopo>): <descrição>

feat(back): adiciona rota de drops
fix(web): corrige tabela de warframes
docs: documenta variáveis de SMTP
```

- **Tipos:** `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`
- **Escopos:** `web`, `back`, `data-warframe`, `infra`, `docs`, `deps` (definidos no [`cog.toml`](cog.toml))
- **Validação:** um git hook (`mise run hooks:install`) rejeita commits fora do padrão.

Regras completas e exemplos no [CONTRIBUTING.md](CONTRIBUTING.md).

## Pasta `refs/`

Pasta local para colocar **referências que a IA (Claude Code, Cursor etc.) deve
poder consultar**: documentação de bibliotecas, dados do jogo, exemplos de builds,
prints, PDFs. O conteúdo **não vai para o git**, só a pasta existe no repositório
(via `refs/.gitkeep`). Detalhes em [docs/arquitetura.md](docs/arquitetura.md#pasta-refs).

## Documentação

- [Arquitetura](docs/arquitetura.md)
- [Variáveis de ambiente](docs/variaveis-de-ambiente.md)
- [data_warframe: dados oficiais da DE](docs/data-warframe.md)
- [Qualidade: testes, auditoria e cobertura](docs/qualidade.md)
- [Deploy em produção](docs/deploy.md)
- [Como contribuir](CONTRIBUTING.md)

## Licença

Distribuído sob a licença [MIT](LICENSE).

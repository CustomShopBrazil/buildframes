# Arquitetura

## Visão geral

O BuildsFrame é um monorepo com o front-end e os serviços de back-end separados
por pasta na raiz.

Em desenvolvimento, **o código da aplicação roda direto na máquina** (`cargo` e
`npm`), e o **Docker fica só com a infraestrutura** de que a aplicação depende
(banco de dados, servidor de e-mail de testes). O `mise` define as versões das
ferramentas, as variáveis de ambiente e as tarefas do dia a dia.

```mermaid
flowchart LR
    subgraph local["Máquina local"]
        web["web<br/>React + Vite<br/>(app/web) :5173"]
        back["back<br/>Rust + Axum<br/>(api/back) :8080"]
        data["data_warframe<br/>Rust + Axum<br/>(api/data_warframe) :8081"]
    end
    de["DE PublicExport<br/>(origin/content.warframe.com)"]
    subgraph docker["Docker"]
        pg[("Postgres<br/>:5432")]
        mail["Mailpit<br/>SMTP :1025 / UI :8025"]
    end
    browser[Navegador] -->|:5173| web
    web -->|"/api/* (proxy do Vite)"| back
    back --> pg
    back -->|SMTP| mail
    back -.->|"HTTP (dados do jogo)"| data
    data -->|"schema warframe"| pg
    data -->|"índice + exports"| de
    browser -.->|":8025 (ver e-mails)"| mail
```

O navegador fala só com o Vite. Toda chamada a `/api/*` é repassada pelo proxy
do Vite ao back. Assim o front não precisa saber o endereço da API e não há
problema de CORS em desenvolvimento.

O **data_warframe** busca os dados oficiais do jogo na DE e os guarda no
schema `warframe` do Postgres. Os outros serviços leem esses dados **pela API
HTTP dele**, nunca direto do banco: cada serviço é dono dos próprios dados.

O **back** lê o catálogo (warframes, armas e mods) do data_warframe por HTTP,
decide quais mods cabem em cada item e guarda as builds no schema `app` do
Postgres.

> O back ainda não usa o Mailpit. As variáveis `SMTP_HOST` e `SMTP_PORT` já estão
> prontas para quando usar.

## Organização das pastas

| Pasta | Conteúdo |
|---|---|
| `api/` | Serviços de back-end. Cada serviço é uma subpasta independente, com seu próprio `Cargo.toml`. |
| `api/back/` | API principal, em Rust com Axum. |
| `api/data_warframe/` | Microsserviço que busca e normaliza os dados oficiais da DE (ver [data-warframe.md](data-warframe.md)). |
| `app/` | Aplicações de front-end. |
| `app/web/` | SPA em React + TypeScript, servida pelo Vite. |
| `docs/` | Documentação (arquitetura, decisões, guias). |
| `scripts/` | Scripts chamados pelas tarefas do `mise.toml`. `scripts/qa/` tem os de qualidade (ver [qualidade.md](qualidade.md)). |
| `.github/` | Pipelines do GitHub Actions (CI, Audit, Coverage) e a action compartilhada `setup`. |
| `refs/` | Referências locais para a IA consultar. Conteúdo fora do git (ver abaixo). |

`api/` fica na raiz para comportar futuros microsserviços lado a lado com o
`back` (ex.: `api/builds/`, `api/catalogo/`).

### Pasta `refs/`

Material de referência para **assistentes de IA** (Claude Code, Cursor etc.)
lerem enquanto trabalham no projeto. Exemplos:

- documentação de bibliotecas e APIs (Axum, sqlx, API pública do Warframe...);
- dados do jogo (listas de mods, warframes, fórmulas de dano);
- exemplos de builds, prints de tela, PDFs, anotações.

Regras:

- **O conteúdo não é versionado.** O `.gitignore` da raiz ignora `refs/*`,
  exceto o `refs/.gitkeep`, que mantém a pasta no repositório. Cada pessoa
  monta o seu `refs/` localmente.
- **Não é documentação do projeto.** O que for decisão ou conhecimento do
  sistema vai para `docs/`, que é versionado.
- **Não guarde segredos** (tokens, `.env` de produção): mesmo fora do git, a IA
  pode ler e repetir esse conteúdo.

### Arquivos `.gitignore`

| Arquivo | Ignora |
|---|---|
| `.gitignore` (raiz) | `.env` (sobrescritas locais e segredos) e o conteúdo de `refs/` |
| `app/web/.gitignore` | `node_modules/`, `dist/`, `*.tsbuildinfo`, cache do Vite, logs |
| `api/back/.gitignore`, `api/data_warframe/.gitignore` | `target/` (saída do cargo) |

Cada projeto cuida dos próprios artefatos. Um novo serviço em `api/` deve trazer
o seu `.gitignore`.

## Componentes

### Front-end — `app/web`

- **Stack:** React 19, TypeScript, Vite, React Router, fontes Rajdhani e Inter
  (`@fontsource`, sem CDN).
- **Telas:**

  | Rota | Tela |
  |---|---|
  | `/` | Arsenal: warframes, primárias, secundárias e corpo a corpo, com busca |
  | `/item?u=<uniqueName>` | Item: imagem, atributos base, dano por tipo ou habilidades, e as builds dele |
  | `/build/new?u=<uniqueName>` e `/build/:id` | Editor de builds |
  | `/builds` | Builds salvas |

- **Editor:** slots de aura, exilus e 8 slots normais, como no jogo. Mostra a
  capacidade (rank 30 ou 40, Orokin Reactor/Catalyst x2, aura somando) e o dreno
  de cada mod, que muda com a polaridade do slot (Forma). Permite rank por mod, e
  os mods podem ser escolhidos com clique ou arrastados. Os atributos finais são
  recalculados na hora.
- `src/lib/calc.ts`: as regras do editor (slots, dreno, capacidade, atributos,
  combinação de elementos), em funções puras e testadas.
- `src/api.ts` concentra as chamadas HTTP, e `src/types.ts` os tipos das
  respostas. Os componentes não usam `fetch` diretamente.
- **Visual:** inspirado nas telas do jogo, em `src/index.css`. Ocupa a largura
  inteira, com o personagem (imagem, nome, atributos) à esquerda e os slots e o
  inventário de mods à direita. O tema é escuro com detalhes dourados.
  - **Cards de mod:** seguem o formato do jogo. A arte oficial vem do
    `ExportManifest`, a moldura tem a cor da raridade, o dreno e a polaridade
    ficam no canto, e o rank e o tipo vão embaixo.
  - **Ícones de polaridade:** a DE não publica esses ícones no PublicExport, então
    o site usa glifos próprios que imitam o formato dos do jogo
    (`src/components/Icons.tsx`). Para usar os oficiais, ver
    `app/web/public/polarities/README.md`.
- `vite.config.ts` define o proxy `/api` → `API_PROXY_TARGET`
  (padrão `http://localhost:8080`).

### Back-end — `api/back`

- **Stack:** Rust (edição 2024), Axum, Tokio, tower-http (CORS e trace),
  tracing, `reqwest` (data_warframe), `sqlx` (Postgres, schema `app`).
- `src/catalog.rs`: busca warframes, armas e mods no data_warframe e guarda uma
  cópia em memória por 10 minutos, por idioma.
- `src/compat.rs`: decide quais mods cabem em cada item. Usa o tipo do mod, o
  `compatName` (Rifle, Shotgun, Volt...) e a classe da arma, e tira variantes
  duplicadas (iniciante, PvP etc.).
- `src/routes.rs`: rotas, todas sob o prefixo `/api`. `migrations/` contém a
  tabela `builds`.

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/health` | Status e versão da API |
| GET | `/api/arsenal?category=` | Warframes e armas montáveis (lista leve) |
| GET | `/api/items/{unique_name}` | Um warframe ou arma, com atributos e habilidades |
| GET | `/api/mods?for=<unique_name>` | Mods que cabem no item |
| GET | `/api/builds?item=` | Builds salvas (opcional: só de um item) |
| POST | `/api/builds` | Cria uma build (`name`, `item_unique_name`, `data`) |
| GET, PUT, DELETE | `/api/builds/{id}` | Abre, atualiza ou exclui uma build |

Todas as rotas do catálogo aceitam `locale` (padrão `pt`). Se o data_warframe
estiver fora do ar, respondem `502`.

Logs controlados por `RUST_LOG` (padrão no `mise.toml`: `info,buildsframe_api=debug,data_warframe=debug`).

### Dados do jogo — `api/data_warframe`

- **Stack:** Rust, Axum, Tokio, `reqwest` (download), `lzma-rs` (índice), `sqlx`
  (Postgres, com migrações).
- **Fontes:** só os endpoints oficiais da DE (PublicExport). Sincroniza os mods
  (`ExportUpgrades`), os warframes (`ExportWarframes`) e as armas
  (`ExportWeapons`) em `en` e `pt`, além das imagens (`ExportManifest`).
- **Sincronização:** ao subir e a cada `DATA_WF_SYNC_INTERVAL` (3h). Só baixa um
  export quando o hash dele muda no índice.
- **Efeitos em números:** cada efeito vira um modelo (`+{0}% Damage`) com os
  números de cada rank e, quando reconhecido, campos como `stat`, `unit`,
  `trigger`, `duration_s` e `max_stacks`.

| Método | Rota | Descrição |
|---|---|---|
| GET | `/health` | Status e versão |
| GET | `/mods` | Lista de mods com filtros (`q`, `type`, `compat`, `locale`...) |
| GET | `/mods/{unique_name}` | Um mod |
| GET | `/items` | Warframes e armas (`kind`, `category`, `q`, `buildable`, `locale`...) |
| GET | `/items/{unique_name}` | Um warframe ou arma |
| GET | `/sync/status` | Última sincronização e hashes |
| POST | `/sync` | Sincroniza agora |

Detalhes, formato dos efeitos e modelo de dados em [data-warframe.md](data-warframe.md).

### Infraestrutura — `docker-compose.yml`

| Serviço | Imagem | Portas | Para quê |
|---|---|---|---|
| `postgres` | `postgres:18-alpine` | 5432 | Banco de dados. Dados persistem no volume `postgres-data`. |
| `mailpit` | `axllent/mailpit:v1.35` | 1025 (SMTP), 8025 (UI) | Captura todo e-mail enviado pela aplicação, sem entregar de verdade. |

Os dois serviços têm healthcheck. O `docker compose up --wait` só retorna
quando estão prontos, então nenhum serviço sobe antes do banco.

O Postgres é compartilhado em dev, mas cada serviço usa o **próprio schema**
(o data_warframe usa `warframe`). Assim as migrações de um não esbarram nas do
outro.

## Ambiente de desenvolvimento

### Ferramentas e variáveis — `mise.toml`

- `[tools]`: Node 24, Rust 1.100, `watchexec` (reinicia o back ao salvar),
  `cocogitto` (valida mensagens de commit), `cargo-audit` e `cargo-llvm-cov`
  (auditoria e cobertura do back) e `actionlint` (valida os workflows).
  `mise install` instala todas, e o CI usa as mesmas versões.
- `[env]`: valores padrão de desenvolvimento (credenciais do Postgres,
  `DATABASE_URL`, SMTP, porta da API, `RUST_LOG`). Valem para todas as tarefas e
  também são lidas pelo `docker-compose.yml`.
- **`.env` na raiz (opcional, fora do git)**: carregado pela linha
  `_.file = ".env"`, no fim do `[env]`. As variáveis dele **sobrescrevem** os
  padrões do `mise.toml`. É onde cada pessoa coloca configurações só suas e
  segredos. O Docker Compose também lê esse arquivo.

A referência de todas as variáveis, com a ordem de prioridade, está em
[variaveis-de-ambiente.md](variaveis-de-ambiente.md).

### Fluxo do `mise run dev`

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
    docker-->>script: Postgres e Mailpit prontos
    script->>back: watchexec -- cargo run
    script->>data: watchexec -- cargo run
    script->>web: npm install && npm run dev
    Dev->>script: Ctrl+C
    script->>back: encerra
    script->>data: encerra
    script->>web: encerra
    script->>docker: down
```

Detalhes do `scripts/dev.sh`:

- **Processos isolados:** back, data_warframe e front rodam cada um no próprio grupo de
  processos (`setsid`). No encerramento, o script mata o grupo inteiro
  (watchexec, cargo, binário da API, npm, vite), sem deixar nada órfão
  ocupando porta.
- **Encerramento garantido:** um `trap` encerra os processos e roda
  `docker compose down` no Ctrl+C, ou quando algum dos processos termina sozinho.
- **Ctrl+C direto do terminal:** a tarefa está com `raw = true` no `mise.toml`,
  para o script receber o sinal sem passar pelo mise.
- **Saída prefixada:** a saída de cada processo aparece com `[back]`, `[data]` ou `[web]`,
  mantendo as cores.

## Como adicionar um novo serviço de back-end

1. Criar `api/<nome>/` com `Cargo.toml`, `src/` e `.gitignore`, usando `api/back`
   (simples) ou `api/data_warframe` (com banco, cliente HTTP e testes de
   integração) como modelo.
2. Escolher uma porta livre e criar as variáveis dele no `[env]` do `mise.toml`.
3. Adicionar uma tarefa `<nome>:dev` no `mise.toml` e uma linha
   `start <nome> <cor> api/<nome> "..."` no `scripts/dev.sh`.
4. Se o front for consumir o serviço, adicionar uma entrada de proxy em
   `app/web/vite.config.ts`.
5. Se o serviço tiver banco, usar um **schema próprio** no Postgres. Se
   precisar de infra nova (Redis, fila etc.), adicionar ao
   `docker-compose.yml`, com healthcheck.
6. Adicionar o nome do serviço como escopo de commit no `cog.toml`.
7. Nada a fazer nas pipelines: os scripts de `scripts/qa/` encontram sozinhos
   toda pasta de `api/` com `Cargo.toml` e rodam check, tests, audit e coverage
   nela.
8. Documentar as rotas na seção do serviço neste arquivo.

## Próximos passos

- Contas de usuário: hoje as builds são públicas, sem dono.
- Arcanes, stance (corpo a corpo), Archon Shards e companions no editor.
- Cálculo mais completo: efeitos condicionais, bônus de sets e dano contra
  facções.
- Envio de e-mail pelo back, testado via Mailpit.
- Build e imagens de produção.

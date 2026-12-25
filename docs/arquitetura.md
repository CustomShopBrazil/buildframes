# Arquitetura

## Visão geral

O Tennos Path é um monorepo com o front-end e os serviços de back-end separados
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

O **back** lê o catálogo (warframes, armas, mods e drops) do data_warframe por
HTTP e entrega ao front. O schema `app` do Postgres fica reservado para as contas
de usuário. Hoje o progresso do jogador fica só no navegador.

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
`back` (ex.: `api/contas/`, `api/catalogo/`).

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
  | `/` | Página inicial, com uma demonstração. Quem já marcou algo vai direto para `/arsenal` |
  | `/about` | A mesma página inicial, sem o desvio |
  | `/mastery` | Como ganhar maestria, resumido da wiki, e onde marcar cada coisa |
  | `/arsenal` | Arsenal: o que o jogador tem e já mestrou, o XP e o MR equivalente, e onde cada item cai |
  | `/planets` | Planetas: missões e Junções por planeta, no mapa normal e no Steel Path (`?v=steel`), e Intrínsecos (`?v=intrinsics`) |
  | `/regions` | Regiões: tudo que dá maestria em cada região (`?g=tau`) |
  | `/updates` | Por update: tudo que dá maestria em cada update (`?g=38`) |
  | `/item?u=<uniqueName>` | Item: imagem, atributos base, onde conseguir, dano por tipo ou habilidades e o link da wiki |

- **Menu:** Maestria (com Arsenal, Planetas e Regiões no submenu) e Por update, em
  `src/components/Nav.tsx`. `/mods` saiu do site e leva para `/mastery`; as
  rotas `/api/mods` e `/api/arsenal` do back continuam. Os mods já marcados ficam no progresso salvo.
- **Maestria:** pensada para quem volta ao jogo.
  - **Marcação:** cada item tem os botões "Tenho" e "Mestrado". Os
    filtros ("Falta mestrar", "Não tenho"...) mostram o que falta.
  - **XP e MR:** o XP de cada item vem do serviço (`mastery_xp`). A soma inclui o
    mapa, o Steel Path e os Intrínsecos (`src/lib/starChart.ts`), e
    `src/lib/mastery.ts` a converte no MR equivalente. Com o MR do jogador
    preenchido, os itens que exigem MR maior ficam marcados.
  - **Onde conseguir:** `src/components/Drops.tsx` agrupa os drops por parte e
    junta os refinamentos de cada relíquia. Também avisa quando a relíquia está
    fora de circulação (vaulted) e mostra onde ela cai. Nos itens que não estão
    na tabela, mostra o texto de aquisição da wiki oficial (em inglês), com o
    crédito e a licença CC BY-NC-SA 3.0.
- **Regiões e updates:** `src/lib/regions.ts` tem os nomes e a
  ordem das regiões; os ids vêm de `api/data_warframe/src/regions.rs`. Uma região
  nova no serviço aparece pelo id até ganhar um nome aqui.
- **Progresso sem login:** `src/lib/progress.ts` guarda tudo no `localStorage`
  do navegador, na chave `tennospath:progress:v1`. A chave antiga
  `buildsframe:progress:v1` é migrada na primeira leitura. O progresso
  sincroniza entre abas e pode ser exportado e importado como JSON de backup.
  Nada disso vai para o servidor.
- **Wiki oficial:** `src/lib/wiki.ts` monta o link
  `https://wiki.warframe.com/w/<Nome_em_inglês>`, e as relíquias vão para a
  página sem "Relic" (`Lith_V20`). Para isso, o back devolve o `name_en` de cada
  item e mod. O link aparece nos cards, no painel lateral, na página do item e
  em cada relíquia.
- **Idioma:** os botões EN / PT do topo trocam os textos do site e os que vêm da
  DE (nomes, descrições, habilidades, efeitos dos mods). `src/lib/i18n.ts` guarda a
  escolha no `localStorage` (`tennospath:lang`, padrão inglês), e os textos
  ficam no próprio componente: `t('Fechar', 'Close')`. `src/lib/names.ts`
  escolhe o nome do item ou mod no idioma. Com o site em português, a busca
  também aceita o nome em inglês. Os links da wiki usam sempre o `name_en`.
- `src/lib/stats.ts`: atributos base, textos do jogo sem as marcações da DE e o
  dreno dos mods.
- `src/api.ts` concentra as chamadas HTTP, e `src/types.ts` os tipos das
  respostas. Os componentes não usam `fetch` diretamente.
- **Visual:** inspirado nas telas do jogo, em `src/index.css`. Ocupa a largura
  inteira, com o resumo ou o personagem à esquerda e as listas à direita. O tema
  é escuro com detalhes dourados.
  - **Cards de mod:** seguem o formato do jogo. A arte oficial vem do
    `ExportManifest`, a moldura tem a cor da raridade, o dreno e a polaridade
    ficam no canto, e o rank e o tipo vão embaixo.
  - **Ícones de polaridade:** a DE não publica esses ícones no PublicExport,
    então o site usa os ícones do jogo baixados da WARFRAME Wiki oficial, em
    `app/web/public/polarities/`. São arte da DE, que a wiki publica como fair
    use. Ficam como arquivos estáticos do site, sem hotlink para a wiki, e são
    pintados com a cor do contexto via `mask`. Os desenhos próprios
    (`src/components/Icons.tsx`) ficam de reserva. Ver
    `app/web/public/polarities/README.md`.
- `vite.config.ts` define o proxy `/api` → `API_PROXY_TARGET`
  (padrão `http://localhost:8080`).

### Back-end — `api/back`

- **Stack:** Rust (edição 2024), Axum, Tokio, tower-http (CORS e trace),
  tracing, `reqwest` (data_warframe), `sqlx` (Postgres, schema `app`).
- `src/catalog.rs`: busca warframes, armas e mods no data_warframe e guarda uma
  cópia em memória por 10 minutos, por idioma.
- `src/collection.rs`: a coleção de mods, com um por nome em inglês e sem as versões de
  iniciante, PvP ou riven.
- `src/routes.rs`: rotas, todas sob o prefixo `/api`. O schema `app` fica
  reservado para as contas de usuário. A tabela `builds` do antigo editor é
  apagada pela migração `0002_remove_builds.sql`.

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/health` | Status e versão da API |
| GET | `/api/arsenal?category=` | Warframes e armas (lista leve, com `max_rank` para o XP de maestria e `name_en` para a wiki) |
| GET | `/api/items/{unique_name}` | Um warframe ou arma, com atributos e habilidades |
| GET | `/api/mods` | Todos os mods colecionáveis, um por nome (sem PvP, iniciante ou riven) |
| GET | `/api/drops?for=<unique_name>` | Onde cai o item (com as partes) ou o mod, pela tabela oficial |
| GET | `/api/mastery` | Os itens que dão maestria, com update e regiões, e as missões do mapa (`nodes`) |
| GET | `/api/drops?name=<nome>` | Onde cai algo pelo nome em inglês, como uma relíquia |

Todas as rotas do catálogo aceitam `locale` (padrão `pt`). Se o data_warframe
estiver fora do ar, respondem `502`. As consultas de drops e de maestria
também ficam em memória por 10 minutos.

Logs controlados por `RUST_LOG` (padrão no `mise.toml`: `info,buildsframe_api=debug,data_warframe=debug`).

### Dados do jogo — `api/data_warframe`

- **Stack:** Rust, Axum, Tokio, `reqwest` (download), `lzma-rs` (índice), `sqlx`
  (Postgres, com migrações).
- **Fontes:** só os endpoints oficiais da DE (PublicExport). Sincroniza os mods
  (`ExportUpgrades`), os warframes (`ExportWarframes`), as armas
  (`ExportWeapons`) e os companheiros (`ExportSentinels`) em `en` e `pt`, além das
  imagens (`ExportManifest`) e da tabela de drops (`warframe.com/droptables`).
  Para os itens sem drop, lê a seção de aquisição da WARFRAME Wiki oficial, que
  também informa o update de cada item.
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
| GET | `/drops?for=` / `?name=` | Onde cai um item, parte, mod ou relíquia |
| GET | `/mastery` | Os itens que dão maestria, com update e regiões, e as missões do mapa |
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
8. Para ir à produção, incluir o serviço no `deploy.yml`, no
   `deploy/docker-compose.prod.yml` e no `deploy/deploy.sh` ([deploy.md](deploy.md)).
9. Documentar as rotas na seção do serviço neste arquivo.

## Próximos passos

- Contas de usuário: hoje o progresso de maestria fica só no navegador. Com
  login, o progresso pode ir para o servidor, importando o JSON exportado.
- Mais itens na maestria: companheiros, Archwing, Necramechs, amps e K-Drives
  (exports `ExportSentinels` e outros).
- Arcanes na coleção (`ExportRelicArcane`).
- Envio de e-mail pelo back, testado via Mailpit.

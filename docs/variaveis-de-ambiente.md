# Variáveis de ambiente

Referência de todas as variáveis de ambiente do sistema: quem lê cada uma, para
que serve e o que configurar em cada ambiente.

## De onde vêm os valores

| Ambiente | Fonte |
|---|---|
| Desenvolvimento | Seção `[env]` do `mise.toml`, carregada automaticamente pelo mise (`mise run ...`, shims ou `mise activate`), mais o `.env` da raiz, se existir. |
| Produção / homologação | A plataforma de deploy: secrets do orquestrador, variáveis do serviço de hospedagem, `.env` no servidor etc. |

O arquivo [`.env-example`](../.env-example) na raiz lista todas as variáveis,
agrupadas por `# front`, `# back` e `# infra`, com valores de desenvolvimento.
É o ponto de partida para montar os secrets de cada ambiente.

### Sobrescrevendo valores em desenvolvimento

O `mise.toml` já traz valores padrão que funcionam sem configuração nenhuma.
Para mudar algum só na sua máquina (outra porta, uma chave de API real...),
crie um `.env` na raiz:

```bash
cp .env-example .env   # depois apague as linhas que não quer mudar
```

O mise lê esse arquivo pela linha `_.file = ".env"`, que fica **no fim** do
`[env]`. A ordem define a prioridade:

1. Valores do `[env]` do `mise.toml` (padrões do projeto)
2. `.env` da raiz, que **sobrescreve** os de cima

Detalhes:

- O `.env` é opcional. Sem ele, o mise segue só com os padrões, sem erro.
- O `.env` está no `.gitignore`: é o lugar para valores pessoais e segredos.
- O Docker Compose também lê o `.env` da raiz automaticamente, então as
  variáveis `POSTGRES_*` ficam consistentes mesmo rodando `docker compose` fora
  do mise.
- **Variáveis que dependem umas das outras precisam ser mudadas juntas.**
  Ex.: ao trocar `POSTGRES_PORT` para `5433`, ajuste também a porta no
  `DATABASE_URL`.
- Depois de criar ou editar o `.env`, confira o resultado com `mise env`.

**Mantenha os três em sincronia:** ao criar, renomear ou remover uma variável,
atualize o `mise.toml`, o `.env-example` e esta página.

Legenda das colunas:

- **Secret:** o valor é sensível. Guarde num gerenciador de secrets, nunca no git nem na imagem.
- **Obrigatória:** o sistema não funciona sem ela. Se não for, a coluna *Padrão* mostra o valor usado quando ela não está definida.

## Front — `app/web`

| Variável | Obrigatória | Padrão | Secret | Lida em |
|---|---|---|---|---|
| `API_PROXY_TARGET` | Não | `http://localhost:8080` | Não | `vite.config.ts` |

### `API_PROXY_TARGET`

Endereço do back para onde o servidor de desenvolvimento do Vite repassa as
requisições `/api/*`.

- **Só desenvolvimento.** Em produção o front é um build estático (`npm run build`,
  pasta `dist/`) e não tem servidor Vite. Lá, quem encaminha `/api` para o back é o
  servidor web ou o proxy reverso (Nginx, Caddy, ingress...).
- O front chama a API sempre por caminho relativo (`/api/...`). Por isso não
  existe uma variável de URL da API no build.

> **Atenção, para o futuro:** variáveis com prefixo `VITE_` são lidas pelo front
> **no momento do build** e ficam gravadas no JavaScript entregue ao navegador.
> Elas viram *build args* da imagem, não variáveis de runtime, e **nunca** podem
> conter segredos.

## Back — `api/back`

| Variável | Obrigatória | Padrão | Secret | Lida em |
|---|---|---|---|---|
| `API_PORT` | Não | `8080` | Não | `src/main.rs` |
| `RUST_LOG` | Não | `info` | Não | `src/main.rs` |
| `DATABASE_URL` | **Sim** | — | **Sim** | `src/config.rs` |
| `DATA_WARFRAME_URL` | Não | `http://localhost:8081` | Não | `src/config.rs` |
| `SMTP_HOST` | Sim\* | — | Não | ainda não usada |
| `SMTP_PORT` | Sim\* | — | Não | ainda não usada |

\* Ainda não são lidas pelo código. Passam a ser obrigatórias quando o back
enviar e-mails.

### `API_PORT`

Porta TCP em que a API escuta. O servidor sempre escuta em `0.0.0.0` (todas as
interfaces), o que já funciona dentro de containers.

### `RUST_LOG`

Filtro de logs do back, na sintaxe do
[`tracing_subscriber::EnvFilter`](https://docs.rs/tracing-subscriber/latest/tracing_subscriber/filter/struct.EnvFilter.html).

| Exemplo | Efeito |
|---|---|
| `info` | Logs `info` ou mais graves de tudo (recomendado em produção) |
| `info,buildsframe_api=debug,data_warframe=debug` | Também os logs `debug` do código dos serviços (padrão em dev) |
| `warn` | Só avisos e erros |

### `DATABASE_URL`

URL de conexão com o Postgres, no formato
`postgres://USUARIO:SENHA@HOST:PORTA/BANCO`.

- O back usa o schema **`app`**, criado ao subir com as migrações de
  `api/back/migrations/`. Hoje o schema não tem tabelas: fica reservado para as
  contas de usuário.
- Em dev aponta para o Postgres do `docker-compose.yml`.
- Em produção, para o banco gerenciado ou o servidor de banco. **Contém a senha:
  tratar como secret.** Se o provedor exigir TLS, acrescente `?sslmode=require`.

### `SMTP_HOST` / `SMTP_PORT`

Servidor SMTP usado para enviar e-mails.

- Em dev apontam para o **Mailpit** (`localhost:1025`), que captura os e-mails sem
  entregá-los de verdade. Eles aparecem em http://localhost:8025.
- Em produção apontam para o provedor de e-mail real. Quando o envio for
  implementado, provavelmente serão necessárias também credenciais
  (ex.: `SMTP_USERNAME`, `SMTP_PASSWORD` como secret) e o remetente. Adicione-as
  aqui e no `.env-example` nesse momento.

### `DATA_WARFRAME_URL`

Endereço do [data_warframe](data-warframe.md), de onde o back lê os dados do
jogo (mods etc.) por HTTP. Em dev é `http://localhost:8081`. Em produção, o
endereço interno do serviço (ex.: `http://data-warframe:8081`), que não precisa
ser exposto na internet.

## data_warframe — `api/data_warframe`

Serviço que busca os dados oficiais da DE. Ver [data-warframe.md](data-warframe.md).
Todas são lidas em `src/config.rs`. O `RUST_LOG` também vale para ele.

| Variável | Obrigatória | Padrão | Secret |
|---|---|---|---|
| `DATA_WF_PORT` | Não | `8081` | Não |
| `DATA_WF_DATABASE_URL` | **Sim** | — | **Sim** |
| `DATA_WF_LOCALES` | Não | `en,pt` | Não |
| `DATA_WF_SYNC_INTERVAL` | Não | `3h` | Não |
| `DATA_WF_SYNC_ON_START` | Não | `true` | Não |
| `DATA_WF_ADMIN_TOKEN` | Não (recomendada em produção) | — | **Sim** |
| `DATA_WF_DROPS_URL` | Não | `https://www.warframe.com/droptables` | Não |
| `DATA_WF_WIKI_URL` | Não | `https://wiki.warframe.com` | Não |
| `DE_ORIGIN_URL` | Não | `https://origin.warframe.com` | Não |
| `DE_CONTENT_URL` | Não | `https://content.warframe.com` | Não |

### `DATA_WF_DATABASE_URL`

Conexão com o Postgres, no mesmo formato de `DATABASE_URL`. O serviço cria e usa
o schema **`warframe`** (`search_path=warframe`), então pode apontar para o
mesmo banco do back sem conflito. Em produção, de preferência use um usuário
próprio, com permissão só nesse schema.

### `DATA_WF_LOCALES`

Idiomas sincronizados, separados por vírgula, com os códigos da DE: `en`, `pt`,
`de`, `es`, `fr`, `it`, `ja`, `ko`, `pl`, `ru`, `tc`, `th`, `tr`, `uk`, `zh`.
O `en` é sempre incluído, porque é a base dos números e das chaves.

### `DATA_WF_SYNC_INTERVAL` / `DATA_WF_SYNC_ON_START`

De quanto em quanto tempo o serviço verifica se a DE publicou dados novos,
com sufixo `s`, `m`, `h` ou `d` (ex.: `30m`). Cada verificação baixa só o índice
(~0,5 KB) e a página da tabela de drops (~4,6 MB, ver `DATA_WF_DROPS_URL`).
Os exports só são baixados quando mudam, e os drops só são regravados quando a
página muda. Com
`DATA_WF_SYNC_ON_START=false`, a primeira verificação espera um intervalo
inteiro, o que é útil para subir rápido em dev quando o banco já tem os dados.

### `DATA_WF_DROPS_URL`

Página oficial da tabela de drops da DE. O endereço padrão redireciona para a
versão atual, num CDN da própria DE. Definida e vazia, o serviço não sincroniza
drops, e o site mostra "não aparece na tabela" para todos os itens. Mude só em
testes.

### `DATA_WF_WIKI_URL`

Endereço da WARFRAME Wiki oficial. Dela vem o texto de como conseguir as armas
que não estão na tabela de drops (ver `docs/data-warframe.md`). Definida e
vazia, o serviço não consulta a wiki, e o site mostra só a explicação genérica.
O texto é CC BY-NC-SA 3.0, ou seja, não comercial: desligue se o projeto virar
comercial.

### `DATA_WF_ADMIN_TOKEN`

Quando definido, o `POST /sync` exige `Authorization: Bearer <token>`. Vazio,
qualquer um que alcance o serviço pode disparar uma sincronização. Isso é
aceitável em dev, mas em produção defina o token.

### `DE_ORIGIN_URL` / `DE_CONTENT_URL`

Endpoints oficiais da DE. Não mude em produção. Existem para os testes
apontarem para uma DE falsa.

## Infra — `docker-compose.yml`

Usadas pelo container do Postgres em desenvolvimento. Em produção só importam
se o banco também rodar em container. Com um banco gerenciado, basta o
`DATABASE_URL` do back.

| Variável | Obrigatória | Padrão | Secret | Lida em |
|---|---|---|---|---|
| `POSTGRES_USER` | Não | `buildsframe` | Não | `docker-compose.yml` |
| `POSTGRES_PASSWORD` | Não | `buildsframe` | **Sim** | `docker-compose.yml` |
| `POSTGRES_DB` | Não | `buildsframe` | Não | `docker-compose.yml` |
| `POSTGRES_PORT` | Não | `5432` | Não | `docker-compose.yml` |

- `POSTGRES_USER`, `POSTGRES_PASSWORD` e `POSTGRES_DB` criam o usuário e o banco
  **somente na primeira inicialização** do volume `postgres-data`. Para mudá-los
  depois em dev, recrie o volume com `mise run infra:reset` (apaga os dados).
- `POSTGRES_PORT` é a porta publicada no host. Mude se a 5432 já estiver em uso,
  e ajuste a porta no `DATABASE_URL` junto.
- Os valores precisam bater com o `DATABASE_URL` do back.

## Variáveis só de ferramenta (não vão para o `.env-example`)

Definidas no `mise.toml` ou no `scripts/dev.sh`, mas não fazem parte do sistema
em si:

| Variável | Para quê |
|---|---|
| `COMPOSE_PROJECT_NAME` | Nome do projeto no Docker Compose (prefixo dos containers e volumes) |
| `CARGO_TERM_COLOR`, `FORCE_COLOR` | Mantêm as cores na saída prefixada do `mise run dev` |

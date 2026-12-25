# Deploy

Produção roda em containers numa VPS. O repositório é público, então **endereço, porta,
domínio, usuário e chave nunca entram no git**: ficam nos secrets do GitHub.

```mermaid
flowchart LR
    U[Navegador] -- HTTPS --> N[nginx do servidor]
    N -- 127.0.0.1 --> W[web<br/>nginx + front]
    subgraph "rede interna do Docker (sem portas no servidor)"
        W -- /api --> B[back]
        B --> D[data-warframe]
        B --> P[(Postgres 18)]
        D --> P
    end
```

## Pipeline (`.github/workflows/deploy.yml`)

A cada push na `master`, ou à mão pela aba *Actions*:

1. roda `mise run check` e `mise run tests`;
2. em paralelo, gera as imagens `tennopath-back`, `tennopath-data` e `tennopath-web` no GHCR,
   com o hash do commit como tag;
3. se tudo passou, copia o compose e o `deploy.sh` para a pasta `tennopath` do usuário no
   servidor e sobe as imagens;
4. confere o `/api/health` pelo domínio público.

Se a versão nova não responder, o `deploy.sh` volta sozinho para a anterior e a pipeline falha.

## Secrets

Ficam no ambiente **`producao`** do repositório (*Settings → Environments*), liberado só para a
branch `master`. PRs, inclusive de forks, não têm acesso a eles.

| Secret | O que é |
|---|---|
| `DEPLOY_HOST` | IP do servidor |
| `DEPLOY_USER` | usuário do SSH (precisa usar o Docker) |
| `DEPLOY_SSH_KEY` | chave privada só deste deploy |
| `DEPLOY_KNOWN_HOSTS` | chave pública do servidor, no formato `servidor ssh-ed25519 AAAA...` |
| `DEPLOY_PORT` | porta do web em `127.0.0.1` no servidor |
| `DEPLOY_DOMAIN` | domínio público, sem `https://` |

A senha do banco e o `DATA_WF_ADMIN_TOKEN` são gerados no primeiro deploy e ficam só no `.env`
do servidor. Perder esse `.env` é perder o acesso ao banco.

## Preparar um servidor (uma vez)

1. Gerar uma chave só para o deploy e pôr a pública no `authorized_keys` do servidor, com a
   opção `restrict`.
2. Preencher os secrets acima.
3. Instalar o [`deploy/nginx-host.conf`](../deploy/nginx-host.conf) no nginx do servidor,
   trocando `__DOMINIO__`, `__PORTA__` e `__CERTIFICADO__`. Rodar `nginx -t` antes do reload.

## No servidor

```bash
cd tennopath
docker compose -p tennopath -f docker-compose.prod.yml ps            # status
docker compose -p tennopath -f docker-compose.prod.yml logs -f back  # logs
./deploy.sh --rollback                                  # volta para a versão anterior
docker exec tennopath-db pg_dump -U tennopath tennopath | gzip > backup.sql.gz
```

- No primeiro deploy o site abre antes de o catálogo estar pronto: o data-warframe leva cerca
  de um minuto para baixar os dados.
- **Migrações não são desfeitas no rollback.** A versão antiga sobe com o banco já migrado, então
  uma migração não deve apagar nem renomear o que a versão anterior ainda usa.

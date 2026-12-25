# data_warframe: dados oficiais da DE

Microsserviço em Rust (`api/data_warframe`) com **uma única responsabilidade**:
buscar os dados do jogo nos endpoints oficiais da Digital Extremes (DE),
converter os efeitos em números e guardar tudo no Postgres. Os outros serviços
(como o `api/back`) leem esses dados **pela API HTTP dele**, nunca direto do
banco.

Hoje ele sincroniza, em inglês e português, os **mods** (`ExportUpgrades`), os
**warframes** (`ExportWarframes`) e as **armas** (`ExportWeapons`), além das
**imagens** (`ExportManifest`) e da **tabela de drops** oficial (onde cada item,
parte ou mod cai). Para as armas que não estão na tabela de drops, busca na
**WARFRAME Wiki oficial** o texto de como conseguir.

## Fontes (oficiais)

| O quê | URL |
|---|---|
| Índice de cada idioma | `https://origin.warframe.com/PublicExport/index_<idioma>.txt.lzma` |
| Índice (alternativa) | o mesmo caminho em `https://content.warframe.com`, usado se o `origin` falhar (pode estar um pouco desatualizado) |
| Arquivos de dados | `https://content.warframe.com/PublicExport/Manifest/<arquivo>!00_<hash>` |
| Tabela de drops | `https://www.warframe.com/droptables`, que redireciona para a página atual num CDN da DE |
| Como conseguir e update de lançamento (complemento) | API da WARFRAME Wiki oficial, `https://wiki.warframe.com/api.php` |

O índice é um arquivo de ~0,5 KB, compactado em LZMA, com uma linha por export:

```
ExportUpgrades_en.json!00_pPJa23Hb0rU0A6uQ9U2jGQ
ExportWarframes_en.json!00_-o+iVPTB1PNWoj1nuo00qw
...
```

O hash muda sempre que a DE publica uma versão nova daquele arquivo.

**A wiki é só complemento.** Ela entra no texto de aquisição dos itens sem drop
na tabela da DE e no update em que cada item saiu, que a DE não publica. Todos os números (atributos, efeitos, chances) vêm da
DE. **Não usamos** warframestat.us, `@wfcd/items` ou qualquer outra fonte de
terceiros.

O texto da wiki é **CC BY-NC-SA 3.0**, em inglês. Quem exibe precisa dar o
crédito com o link da página e não pode usar para fins comerciais. O site mostra
o crédito junto do texto. Se o projeto virar comercial, esse complemento
precisa sair (`DATA_WF_WIKI_URL=` vazio).

## Sincronização

```mermaid
flowchart LR
    idx["1. baixa o índice<br/>(0,5 KB, LZMA)"] --> cmp{"2. hash mudou?"}
    cmp -- não --> fim[nada a fazer]
    cmp -- sim --> dl["3. baixa o export<br/>(~3 MB)"]
    dl --> raw["4. guarda o JSON bruto"]
    raw --> norm["5. normaliza, converte<br/>efeitos e faz upsert"]
    norm --> run["6. registra a execução"]
```

1. **Índice:** para cada idioma (`en` primeiro, que é o idioma base), baixa o
   índice e descompacta o LZMA.
2. **Hash:** compara o hash de cada export com o último salvo em
   `export_files`. Sem mudança, nada é baixado. A exceção é quando o parser
   melhorou: cada export guarda a `PARSER_VERSION` (`src/db.rs`) que o
   processou, e uma versão nova reprocessa tudo na próxima sincronização, mesmo
   sem update da DE. Uma sincronização sem
   novidades leva ~0,5 s e baixa só o índice.
3. **Export:** baixa o arquivo, com 3 tentativas e espera crescente entre elas.
   Se o JSON vier com caracteres de controle crus (já aconteceu na DE), eles são
   limpos antes de ler.
4. **JSON bruto:** guarda o arquivo como veio em `raw_exports`, mantendo as 5
   versões mais recentes. Isso permite reprocessar sem baixar de novo e comparar
   o que mudou entre updates do jogo.
5. **Gravação:** grava em uma transação.
   - **Inglês:** grava em `mods`. Um mod que sumiu do export **não é apagado**:
     ganha `removed_at`, porque o progresso salvo dos jogadores pode referenciá-lo. Se ele
     voltar, o `removed_at` é limpo.
   - **Outros idiomas:** grava em `mod_translations`. Se o inglês mudou na mesma
     execução, as traduções são reaplicadas mesmo sem mudança de hash, porque
     pode haver mods novos.
6. **Histórico:** registra a execução em `sync_runs`, com status, exports
   atualizados, contagens e erro.

**Tabela de drops:** depois dos exports, o serviço baixa a página oficial de
drops (~4,6 MB de HTML, sem hash publicado) e compara o **SHA-256** do conteúdo
com o último salvo em `export_files` (export `droptables`). Se mudou, lê as
seções e **troca a tabela `drops` inteira** (~45 mil linhas).
- **Seções lidas:** missões (com rotação), relíquias (com refinamento), chaves,
  recompensas dinâmicas, sorties, bounties (com estágio) e drops por inimigo
  (com a chance de a fonte dar drop).
- **Seções ignoradas:** as "...ByDrop", que repetem as mesmas linhas agrupadas
  pelo item.
- **Falhas:** um erro aqui **não derruba** a sincronização dos exports. Ele fica
  em `summary.drops_error`, e uma página sem nenhuma linha reconhecível mantém a
  versão anterior.

**Wiki (update de cada item):** `src/wiki_data.rs` lê os módulos de dados da wiki
(`Module:Weapons/data/*`, `Module:Warframes/data`, `Module:Companions/data`,
`Module:Missions/data` e `Module:Version/data`). São tabelas Lua literais; nenhum código é executado. Eles
só são baixados quando algum tem revisão nova.
- **Item:** casado pelo nome ou pelo `InternalName` (= `uniqueName` da DE).
- **Update:** cada versão entra no último update com nome próprio do mesmo número.
  A 38.5 fica em "Warframe: 1999", e a 31.7 em "Angels of the Zariman". Sem nome
  próprio, fica "Update 33".
- **Mapa:** as missões e Junções com XP de maestria vão para `star_chart_nodes`. O
  Steel Path dá o mesmo XP de novo. As missões sem XP (Dark Sectors, Lua, Void...)
  ficam fora.
- **Falhas:** ficam em `summary.wiki_data_error` e mantêm os dados anteriores.

**Wiki (itens sem drop):** depois dos drops, o serviço cruza os itens que dão
maestria com a tabela. Os que não têm nenhuma linha (mesma regra do `GET /drops`)
são procurados na wiki pelo nome em inglês. A página dos warframes e companheiros
guarda o texto em `Nome/Main`:
1. **Revisões:** uma consulta `action=query&prop=revisions` a cada 50 títulos,
   só com o id da revisão. São poucas consultas para os ~500 itens.
2. **Só o que mudou:** relê as páginas novas, com revisão nova ou lidas há mais
   de 7 dias. Os 7 dias existem porque parte do texto vem de outras páginas
   (`{{Transclude}}`), que mudam sem mudar a revisão.
3. **Texto:** recorta a seção `==Acquisition==` do wikitext e pede à própria
   wiki o HTML dela (`action=parse`), que resolve os templates. Ficam só os
   parágrafos e listas (até 6), sem tabelas de fabricação nem notas. As moedas
   saem por extenso ("25,000 Credits", "610 Ducats").
4. **Gentileza:** meio segundo de pausa entre as consultas, User-Agent genérico
   do serviço. A primeira leitura leva ~5 minutos; as seguintes, segundos.
5. **Versão da extração:** `wiki::EXTRACTOR_VERSION` fica em `export_files`
   (export `wiki_acquisition`). Ao mudar a extração, aumente a versão: tudo é
   relido.
- **Falhas:** como nos drops, um erro aqui **não derruba** a sincronização. Ele
  fica em `summary.wiki_error`, e o resumo traz `wiki_pages` (itens com página)
  e `wiki_fetched` (quantas foram relidas). Sem a tabela de drops, essas páginas não
  são consultadas, porque todo item pareceria "sem drop".

**Regiões:** `src/regions.rs` diz de onde vem cada item que dá maestria e grava em
`item_regions`. Um item pode ter várias. As regras, em ordem:
1. **Tabela de drops:** a seção (`tauRewards` → `tau`) ou o começo da fonte
   (`Höllvania/...` → `hollvania`).
2. **Sem drop:** palavras-chave no primeiro parágrafo do texto da wiki, sem os
   pré-requisitos. É uma heurística e pode errar em textos fora do padrão.
3. **Peças modulares:** o caminho do `uniqueName` indica o vendedor.
4. `enemies`, `special` e `event` só ficam se não houver um lugar mais específico, e
   `other` só se não houver pista nenhuma.

**XP de maestria:** `items.mastery_xp` é o total no rank máximo: 200 por rank para
warframes, companheiros, Archwings, Necramechs e K-Drives, e 100 para as armas. Nas
modulares, conta só a peça que dá maestria (ponta da Zaw, câmara da Kitgun, prisma do
Amp...). `NULL` = não dá (armas exaltadas, outras peças).
O Plexus não está em nenhum export da DE, então o parser o acrescenta. A lista foi
conferida com a [checklist da wiki](https://wiki.warframe.com/w/Mastery_Rank_Checklist).

**Uma sincronização por vez:** o serviço usa um lock do próprio Postgres
(`pg_try_advisory_lock`). Mesmo com várias instâncias rodando, só uma
sincroniza. As outras recebem "já em andamento".

**Quando roda:** ao subir o serviço e depois a cada `DATA_WF_SYNC_INTERVAL`
(padrão 3h). Também pode rodar manualmente, pelo `POST /sync` ou pelo
`mise run data:sync`.

## Normalização

| Campo da DE | Vira | Observação |
|---|---|---|
| `polarity: AP_ATTACK` | `polarity: madurai` | `AP_DEFENSE` → vazarin, `AP_TACTIC` → naramon, `AP_POWER` → zenurik, `AP_WARD` → unairu, `AP_PRECEPT` → penjaga, `AP_UMBRA` → umbra, `AP_UNIVERSAL` → universal, `AP_ANY` → any. O código original fica em `polarity_code`. |
| `rarity: UNCOMMON` | `rarity: uncommon` | |
| `isUtility` | `is_exilus` | |
| `subtype: /Lotus/Powersuits/Volt/...` | `is_augment`, `augment_for` | É o sinal confiável de augment (o warframe-items erra esse campo). |
| `upgradeEntries` | `is_riven` | Rivens têm atributos aleatórios, sem `levelStats`. |
| `fusionLimit` | `fusion_limit` | Rank máximo. |
| `type: ---` | `type: null` | |

O item original, exatamente como a DE publicou, fica em `raw`.

**Nomes repetidos:** a DE usa o mesmo nome para variantes diferentes. Por
exemplo, há três "Serration": a normal (rank máx. 10), uma de rank 5 e uma de
iniciante, de rank 3. Use sempre o `unique_name` como identificador.

## Efeitos em números

Os efeitos de cada rank vêm da DE como texto (`levelStats`). O serviço converte
cada linha num **efeito** com um modelo e os números de cada rank:

```json
{
  "kind": "stat",
  "template": "+{0}% Damage",
  "values": [[15], [30], [45], "...", [165]],
  "stat": "damage",
  "unit": "percent",
  "ranks": [{ "value": 15 }, { "value": 30 }, "...", { "value": 165 }]
}
```

| `kind` | Quando | Campos extras |
|---|---|---|
| `stat` | Um atributo com um número: `+15% Damage`, `-75% Status Duration on Self`, `+42m Loot Radar`, `+60% Critical Chance when Aiming` | `stat`, `unit`, `condition`, `ranks[].value` (com sinal) |
| `triggered` | Ativado por evento: `On Kill:\n+30% Multishot for 20s. Stacks up to 4x.` | `trigger` (`kill`), `stat`, `unit`, `condition`, `ranks[].value`, `ranks[].duration_s`, `ranks[].max_stacks` |
| `text` | Qualquer outro formato: `Health Orbs grant 450 Armor, stacking up to 3x...` | só `template` e `values` |

Em todo efeito:

- **`template` e `values`:** existem sempre, inclusive em `text`. `values[rank]`
  lista os números na ordem em que aparecem no texto (`{0}`, `{1}`...), então
  sempre dá para mostrar como o efeito escala por rank.
- **`unit`:** `percent`, `seconds`, `meters`, `multiplier` ou `flat`.
- **`damage_types`:** sai das tags de cor da DE. Por exemplo,
  `<DT_FIRE_COLOR>Heat` vira `heat`. Os tipos são impact, puncture, slash, heat,
  cold, electricity, toxin, blast, corrosive, gas, magnetic, radiation, viral,
  tau e void.
- **`lower_is_better`:** vem da tag `<LOWER_IS_BETTER>` (ex.: cooldown).
- **Chaves de stat:** em `snake_case` e sempre a partir do **inglês**
  (`critical_chance`, `status_duration`...), para ficarem estáveis entre idiomas.

**Cobertura atual** (dados reais de dezembro/2026, 1.838 efeitos): 1.072 `stat`
(58%), 52 `triggered` e 714 `text`. Todos os 1.838 têm os números por rank.
Novos padrões podem ser reconhecidos em `src/parse/stats.rs`, sem mudar o
formato da API: um efeito `text` só ganha campos.

## API HTTP

Porta `DATA_WF_PORT` (padrão 8081).

| Método | Rota | Descrição |
|---|---|---|
| GET | `/health` | Status e versão |
| GET | `/mods` | Lista de mods (ver filtros abaixo) |
| GET | `/mods/{unique_name}` | Um mod. O `unique_name` vai sem a barra inicial: `/mods/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod` |
| GET | `/items`, `/items/{unique_name}` | Warframes e armas (ver abaixo) |
| GET | `/drops?for={unique_name}` | Onde cai um warframe, arma (com as partes) ou mod |
| GET | `/drops?name={nome}` | Onde cai algo pelo nome em inglês da tabela, como uma relíquia (`Axi A1 Relic`) |
| GET | `/mastery?locale=` | Tudo que dá maestria: `items` (com `mastery_xp`, `update` e `regions`), as missões do mapa (`nodes`) e os updates do jogo (`updates`, do mais novo para o mais antigo) |
| GET | `/sync/status` | Última execução, última execução com sucesso e hash atual de cada export |
| POST | `/sync` | Sincroniza agora e devolve o relatório. Responde `409` se já houver uma em andamento. Exige `Authorization: Bearer <DATA_WF_ADMIN_TOKEN>` quando o token está definido. |

Filtros de `GET /mods`:

| Parâmetro | Exemplo | Efeito |
|---|---|---|
| `q` | `q=serration` | Nome contém (sem diferenciar maiúsculas) |
| `type` | `type=primary` | Tipo do mod (`PRIMARY`, `WARFRAME`, `MELEE`, `AURA`...) |
| `compat` | `compat=Rifle` | Compatibilidade (`compatName`) |
| `locale` | `locale=pt` | Idioma do nome, da descrição e de `level_stats` |
| `include_removed` | `include_removed=true` | Inclui mods que saíram do jogo |
| `limit`, `offset` | `limit=50&offset=100` | Paginação (padrão 100, máximo 2000) |

Resposta:

```json
{
  "total": 1632, "limit": 100, "offset": 0,
  "items": [{
    "unique_name": "/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod",
    "name": "Serration", "type": "PRIMARY", "compat_name": "Rifle",
    "polarity": "madurai", "rarity": "uncommon", "base_drain": 4, "fusion_limit": 10,
    "is_exilus": false, "is_augment": false, "is_riven": false, "mod_set": null,
    "level_stats": [["+15% de Dano"], "...", ["+165% de Dano"]],
    "effects": [{ "kind": "stat", "stat": "damage", "unit": "percent", "...": "..." }],
    "updated_at": "2026-12-20T08:01:47Z", "removed_at": null
  }]
}
```

Com `locale=pt`, **`level_stats` vem traduzido**, para exibir, e **`effects`
continua do inglês**, com as chaves e os números para calcular. A DE mantém o
nome da maioria dos mods em inglês mesmo no export `pt`.

### Warframes e armas: `GET /items`

| Parâmetro | Exemplo | Efeito |
|---|---|---|
| `kind` | `kind=weapon` | `warframe` ou `weapon` |
| `category` | `category=primary` | `warframe`, `primary`, `secondary`, `melee`; os não montáveis são `archwing`, `necramech`, `archgun`, `archmelee`, `companion` e `other` |
| `q` | `q=volt` | Nome contém |
| `buildable` | `buildable=all` | Padrão `true`: só o que dá para montar build. `false` traz os não montáveis, e `all` traz tudo |
| `locale`, `include_removed`, `limit`, `offset` | | Iguais aos de `/mods` |

`GET /items/{unique_name}` devolve um item. Cada item tem `unique_name`, `kind`,
`category`, `name`, `description`, `passive`, `mastery_req`, `buildable`,
`image`, `stats` e `abilities`.

- **Warframe:** `stats` traz `health`, `shield_capacity`, `armor`, `energy_max`
  e `sprint_speed`. As habilidades vêm no idioma pedido.
- **Arma:** `stats` traz:
  - `total_damage` e `damage` (dano por tipo: `impact`, `puncture`, `slash`,
    `heat`...);
  - `critical_chance`, `critical_multiplier` e `status_chance`;
  - `fire_rate`, `multishot`, `magazine_size` e `reload_time`;
  - `range`, `combo_duration` e os demais atributos de corpo a corpo;
  - `disposition` (disposição de riven), `trigger`, `noise` e `max_rank` (30 ou
    40);
  - `weapon_class`: `rifle`, `shotgun`, `bow`, `sniper`, `pistol` ou `melee`.
- **Classe da arma:** a DE não publica a classe. Ela é deduzida pelo caminho
  (`/Shotgun/`, `Bow`, `Sniper`), por multishot ≥ 4 (escopetas) e pela arma
  base da variante (`Kuva Hek` herda do `Hek`). É ela que diz quais mods servem.
- **Montável:** peças de kitgun e de zaw, armas de Archwing, de companions e
  itens especiais ficam com `buildable = false`.

Mods e itens trazem `image`, a URL oficial
(`https://content.warframe.com/PublicExport/<textureLocation>`).

### Drops: `GET /drops`

A tabela da DE usa os nomes em inglês. O serviço resolve o `unique_name` para
esse nome e procura assim:
- **Warframe ou arma:** pega o item e as partes dele (`Volt Prime Blueprint`,
  `Volt Prime Neuroptics Blueprint`...). Não pega as de outro item cujo nome
  começa igual e é maior: o `Braton` não leva o `Braton Prime Stock`, que é do
  `Braton Prime`.
- **Mod:** pelo nome exato.

```json
{
  "name": "Volt Prime",
  "items": [{
    "section": "relicRewards", "source": "Axi V1 Relic", "detail": "Intact",
    "item": "Volt Prime Neuroptics Blueprint", "rarity": "Uncommon",
    "chance": 11.0, "source_chance": null, "relic_available": false
  }]
}
```

- **`chance`:** a chance do item quando a fonte dá drop, em %.
- **`source_chance`:** nos inimigos, a chance de o inimigo dar um drop dessa
  tabela. A chance final é `chance × source_chance / 100`, e a lista vem
  ordenada por ela.
- **`relic_available`:** nas relíquias, diz se ela ainda cai em alguma missão.
  `false` quer dizer fora de circulação (vaulted).
- **Sem drop:** itens do Mercado, do Dojo ou de vendedores voltam com
  `items: []`. Nas armas, `wiki` traz o texto de aquisição da wiki, quando
  houver:

```json
{
  "name": "Lex", "items": [],
  "wiki": {
    "title": "Lex", "url": "https://wiki.warframe.com/w/Lex",
    "paragraphs": ["A built Lex can be purchased from the Market for 50,000 Credits."],
    "license": "CC BY-NC-SA 3.0", "source": "WARFRAME Wiki"
  }
}
```

  Nos outros casos, `wiki` vem `null`.
- **Limite:** até 500 linhas por consulta.

## Banco de dados

Schema próprio, **`warframe`**, no Postgres. Só o `data_warframe` escreve nele.
A conexão usa `search_path=warframe`, e o schema e as migrações
(`migrations/`) são criados ao subir o serviço.

| Tabela | Conteúdo |
|---|---|
| `export_files` | Hash atual de cada export por idioma (detecção de mudança) |
| `raw_exports` | JSON bruto das últimas 5 versões de cada export/idioma |
| `mods` | Mods normalizados (inglês), com `effects`, `level_stats` e `raw` |
| `mod_translations` | Nome, descrição, `level_stats` e `effects` por idioma |
| `mod_sets` | Sets de mods (ex.: Vigilante), com o efeito por número de peças |
| `items` | Warframes, armas e companheiros normalizados (inglês), com `stats`, `abilities` e `raw` |
| `item_translations` | Nome, descrição, passiva e habilidades por idioma |
| `images` | URL oficial da imagem por `uniqueName` (do `ExportManifest`, ~20 mil) |
| `drops` | Tabela de drops oficial: seção, fonte, rotação/refinamento, item (inglês) e chances |
| `wiki_acquisition` | Texto de aquisição da wiki para os itens sem drop: título, URL, revisão lida e parágrafos |
| `game_updates` | Updates do jogo: nome, número e data |
| `wiki_releases` | Update em que cada item saiu, segundo a wiki |
| `star_chart_nodes` | Missões e Junções que dão maestria: planeta, tipo, nível e XP |
| `item_regions` | Regiões de onde vem cada item que dá maestria |
| `sync_runs` | Histórico de sincronizações |

## Como rodar

```bash
mise run dev         # sobe tudo, inclusive o data_warframe ([data] na saída)
mise run data:dev    # só o data_warframe (requer a infra de pé)
mise run data:sync   # sincroniza uma vez e mostra o relatório em JSON
```

O binário também aceita os modos direto: `data_warframe serve` (padrão) ou
`data_warframe sync`. Os logs vão para o stderr, então a saída do `sync` pode
ir para outro programa (`| jq`).

## Testes

- **Unidade** (`src/**`): conversão dos efeitos (cada formato), normalização,
  leitura do índice, configuração.
- **Integração** (`tests/`): uma **DE falsa** (`wiremock`) serve um índice LZMA
  e um recorte pequeno dos exports reais (`tests/fixtures/`), e um **Postgres
  real** recebe um banco temporário por teste (`#[sqlx::test]`). Cobrem:
  - sincronização completa (en + pt) e o comportamento sem mudança, em que nada
    é baixado;
  - mod removido do jogo;
  - fallback do `origin` para o `content`;
  - falha da DE registrada no histórico;
  - lock contra sincronizações simultâneas;
  - tabela de drops: leitura, página sem mudança, página inválida que não apaga
    os dados e a busca por item, parte, mod e relíquia
    (`tests/fixtures/droptables.html`);
  - wiki (uma wiki falsa com a API do MediaWiki): só as armas sem drop, página
    sem seção de aquisição, revisão nova, extração nova, wiki fora do ar e sem
    tabela de drops;
  - `GET /mastery`: update pelos módulos da wiki e região pelos drops ou pelo texto;
  - todas as rotas da API.

Os testes de integração precisam do Postgres. `mise run tests` já o sobe antes,
pela tarefa `infra:db`, e o CI faz o mesmo.

## Próximos passos

- Arcanes (`ExportRelicArcane`) e companions (`ExportSentinels`).
- Armas modulares montadas (kitgun, zaw) a partir das peças.
- Reconhecer mais padrões de efeito (hoje 39% ficam como `text`).

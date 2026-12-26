# data_warframe: DE's official data

A Rust microservice (`api/data_warframe`) with **a single responsibility**: fetch the
game data from Digital Extremes' (DE) official endpoints, convert the effects to numbers
and store everything in Postgres. The other services (such as `api/back`) read that data
**through its HTTP API**, never straight from the database.

Today it syncs, in English and Portuguese, the **mods** (`ExportUpgrades`), the
**warframes** (`ExportWarframes`), the **weapons** (`ExportWeapons`) and the **companions**
(`ExportSentinels`), plus the **parts** that build each item (`ExportRecipes` and
`ExportResources`), the **images** (`ExportManifest`) and the official **drop table**
(where each item, part or mod drops). The **official WARFRAME Wiki** fills in what DE does
not publish: how to get the items that are not in the drop table, the update each item came
out in and the star chart missions.

## Sources (official)

| What | URL |
|---|---|
| Index for each language | `https://origin.warframe.com/PublicExport/index_<language>.txt.lzma` |
| Index (fallback) | the same path on `https://content.warframe.com`, used if `origin` fails (it can be slightly out of date) |
| Data files | `https://content.warframe.com/PublicExport/Manifest/<file>!00_<hash>` |
| Drop table | `https://www.warframe.com/droptables`, which redirects to the current page on a DE CDN |
| How to get items, release update and star chart (complement) | the official WARFRAME Wiki API, `https://wiki.warframe.com/api.php` |

The index is a ~0.5 KB file, compressed with LZMA, with one line per export:

```
ExportUpgrades_en.json!00_pPJa23Hb0rU0A6uQ9U2jGQ
ExportWarframes_en.json!00_-o+iVPTB1PNWoj1nuo00qw
...
```

The hash changes whenever DE publishes a new version of that file.

**The wiki is only a complement.** It provides the acquisition text of the items with no
drop in DE's table, the update each item came out in and the star chart missions, which DE
does not publish. All the other numbers (stats, effects, chances) come from DE. **We do
not use** warframestat.us, `@wfcd/items` or any other third-party source.

The wiki text is **CC BY-NC-SA 3.0**, in English. Whoever displays it must credit it with
the page link and cannot use it commercially. The site shows the credit next to the text.
If the project becomes commercial, this complement has to go (empty `DATA_WF_WIKI_URL=`).

## Sync

```mermaid
flowchart LR
    idx["1. download the index<br/>(0.5 KB, LZMA)"] --> cmp{"2. did the hash change?"}
    cmp -- no --> done[nothing to do]
    cmp -- yes --> dl["3. download the export<br/>(~3 MB)"]
    dl --> raw["4. store the raw JSON"]
    raw --> norm["5. normalize, convert<br/>effects and upsert"]
    norm --> run["6. record the run"]
```

1. **Index:** for each language (`en` first, as the base language), it downloads the index
   and decompresses the LZMA.
2. **Hash:** it compares the hash of each export with the last one saved in
   `export_files`. With no change, nothing is downloaded. The exception is when the parser
   got better: each export keeps the `PARSER_VERSION` (`src/db.rs`) that processed it, and
   a new version reprocesses everything on the next sync, even with no update from DE. A
   sync with nothing new takes ~0.5 s for the exports and downloads only their index.
3. **Export:** it downloads the file, with 3 attempts and a growing wait between them. If
   the JSON has raw control characters (it has happened at DE), they are cleaned up before
   parsing.
4. **Raw JSON:** it stores the file as it came in `raw_exports`, keeping the 5 most recent
   versions. This makes it possible to reprocess without downloading again and to compare
   what changed between game updates.
5. **Writing:** it writes in one transaction.
   - **English:** it writes to `mods`. A mod that disappeared from the export is **not
     deleted**: it gets a `removed_at`, because players' saved progress may refer to it. If
     it comes back, `removed_at` is cleared.
   - **Other languages:** it writes to `mod_translations`. If English changed in the same
     run, the translations are applied again even with no hash change, because there may be
     new mods.
6. **History:** it records the run in `sync_runs`, with the status, updated exports, counts
   and error.

**Drop table:** after the exports, the service downloads the official drop page (~4.6 MB
of HTML, with no published hash) and compares the **SHA-256** of the content with the last
one saved in `export_files` (`droptables` export). If it changed, it reads the sections and
**replaces the whole `drops` table** (~45 thousand rows).
- **Sections read:** missions (with rotation), relics (with refinement), keys, dynamic
  rewards, sorties, bounties (with stage) and enemy drops (with the chance of the source
  dropping something).
- **Sections ignored:** the "...ByDrop" ones, which repeat the same rows grouped by item.
- **Failures:** an error here **does not break** the export sync. It goes to
  `summary.drops_error`, and a page with no recognizable row keeps the previous version.

**Wiki (update of each item and star chart):** `src/wiki_data.rs` reads the wiki's data
modules (`Module:Weapons/data/*`, `Module:Warframes/data`, `Module:Companions/data`,
`Module:Missions/data` and `Module:Version/data`). They are literal Lua tables; no code is
executed. They are only downloaded when one of them has a new revision.
- **Item:** matched by name or by `InternalName` (= DE's `uniqueName`).
- **Update:** each version goes into the last named update with the same number. 38.5 goes
  into "Warframe: 1999", and 31.7 into "Angels of the Zariman". With no name of its own, it
  becomes "Update 33".
- **Star chart:** missions and Junctions with mastery XP go to `star_chart_nodes`. The
  Steel Path gives the same XP again. Missions without XP (Dark Sectors, Deimos, Lua, Void...) are
  left out.
- **Failures:** they go to `summary.wiki_data_error` and keep the previous data.

**Wiki (items with no drop):** after the drops, the service matches the items that give
mastery against the table. The ones with no row (same rule as `GET /drops`) are looked up
on the wiki by their English name. The page of warframes and companions keeps the text in
`Name/Main`:
1. **Revisions:** one `action=query&prop=revisions` query for every 50 titles, with only
   the revision id. It takes a few queries for the ~500 items.
2. **Only what changed:** it reads again the pages that are new, have a new revision or
   were read more than 7 days ago. The 7 days exist because part of the text comes from
   other pages (`{{Transclude}}`), which change without changing the revision.
3. **Text:** it cuts the `==Acquisition==` section out of the wikitext and asks the wiki
   itself for its HTML (`action=parse`), which resolves the templates. Only paragraphs and
   lists are kept (up to 6), with no crafting tables or notes. Currencies are written out
   ("25,000 Credits", "610 Ducats").
4. **Being polite:** half a second between queries, and the service's generic User-Agent.
   The first read takes ~5 minutes; the next ones, seconds.
5. **Extraction version:** `wiki::EXTRACTOR_VERSION` is kept in `export_files`
   (`wiki_acquisition` export). When you change the extraction, raise the version: everything
   is read again.
- **Failures:** as with drops, an error here **does not break** the sync. It goes to
  `summary.wiki_error`, and the summary has `wiki_pages` (items with a page) and
  `wiki_fetched` (how many were read again). Without the drop table, these pages are not
  queried, because every item would look like it has no drop.

**Parts:** `src/parse/parts.rs` reads the recipe of each item and writes its blueprint and
components to `item_parts`, and their names to `part_names`.
- **Resources are left out** (Orokin Cell, Forma, Fieldron...). DE has no field that tells
  them apart, so the parser goes by the path.
- **Items built only from resources** (Skana, Carrier) or with no recipe (Lex) have no parts.
- **Weapons used as parts** count too: Akbronco takes two Broncos.
- **Two recipes for one item** (Brakk, Detron): the one with more components wins.
- `ExportRecipes` is the same in every language, so only the English one is read.

**Vaulted items:** `items.vaulted` is true when some part only comes from relics that no
longer drop in any mission. It is recalculated from the drop table on every sync.

**Regions:** `src/regions.rs` says where each item that gives mastery comes from and writes
it to `item_regions`. An item can have several. The rules, in order:
1. **Drop table:** the section (`tauRewards` → `tau`) or the start of the source
   (`Höllvania/...` → `hollvania`).
2. **No drop:** keywords in the first paragraph of the wiki text, without the
   prerequisites. It is a heuristic and can be wrong for unusual texts.
3. **Modular parts:** the `uniqueName` path tells the vendor.
4. `enemies`, `special` and `event` only stay if there is no more specific place, and
   `other` only if there is no clue at all.

**Mastery XP:** `items.mastery_xp` is the total at max rank: 200 per rank for warframes,
companions, Archwings, Necramechs and K-Drives, and 100 for weapons. For modular items, only
the part that gives mastery counts (Zaw strike, Kitgun chamber, Amp prism...). `NULL` = it
gives none (exalted weapons, other parts). The Plexus is not in any DE export, so the parser
adds it. The list was checked against the
[wiki checklist](https://wiki.warframe.com/w/Mastery_Rank_Checklist).

**One sync at a time:** the service uses a lock from Postgres itself
(`pg_try_advisory_lock`). Even with several instances running, only one syncs. The others
are told that a sync is already running.

**When it runs:** when the service starts and then every `DATA_WF_SYNC_INTERVAL` (default
3h). It can also run by hand, through `POST /sync` or `mise run data:sync`.

## Normalization

| DE field | Becomes | Note |
|---|---|---|
| `polarity: AP_ATTACK` | `polarity: madurai` | `AP_DEFENSE` → vazarin, `AP_TACTIC` → naramon, `AP_POWER` → zenurik, `AP_WARD` → unairu, `AP_PRECEPT` → penjaga, `AP_UMBRA` → umbra, `AP_UNIVERSAL` → universal, `AP_ANY` → any. The original code stays in `polarity_code`. |
| `rarity: UNCOMMON` | `rarity: uncommon` | |
| `isUtility` | `is_exilus` | |
| `subtype: /Lotus/Powersuits/Volt/...` | `is_augment`, `augment_for` | It is the reliable sign of an augment (warframe-items gets this field wrong). |
| `upgradeEntries` | `is_riven` | Rivens have random stats, with no `levelStats`. |
| `fusionLimit` | `fusion_limit` | Max rank. |
| `type: ---` | `type: null` | |

The original item, exactly as DE published it, stays in `raw`.

**Repeated names:** DE uses the same name for different variants. For example, there are
three "Serration" mods: the normal one (max rank 10), a rank 5 one and a beginner one with
max rank 3. Always use `unique_name` as the identifier.

## Effects as numbers

The effects of each rank come from DE as text (`levelStats`). The service converts each line
into an **effect** with a template and the numbers for each rank:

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

| `kind` | When | Extra fields |
|---|---|---|
| `stat` | A stat with a number: `+15% Damage`, `-75% Status Duration on Self`, `+42m Loot Radar`, `+60% Critical Chance when Aiming` | `stat`, `unit`, `condition`, `ranks[].value` (signed) |
| `triggered` | Activated by an event: `On Kill:\n+30% Multishot for 20s. Stacks up to 4x.` | `trigger` (`kill`), `stat`, `unit`, `condition`, `ranks[].value`, `ranks[].duration_s`, `ranks[].max_stacks` |
| `text` | Any other format: `Health Orbs grant 450 Armor, stacking up to 3x...` | only `template` and `values` |

In every effect:

- **`template` and `values`:** they are always there, including in `text`. `values[rank]`
  lists the numbers in the order they appear in the text (`{0}`, `{1}`...), so you can always
  show how the effect scales by rank.
- **`unit`:** `percent`, `seconds`, `meters`, `multiplier` or `flat`.
- **`damage_types`:** it comes from DE's color tags. For example, `<DT_FIRE_COLOR>Heat`
  becomes `heat`. The types are impact, puncture, slash, heat, cold, electricity, toxin,
  blast, corrosive, gas, magnetic, radiation, viral, tau and void.
- **`lower_is_better`:** it comes from the `<LOWER_IS_BETTER>` tag (e.g. cooldown).
- **Stat keys:** in `snake_case` and always from **English** (`critical_chance`,
  `status_duration`...), so they are stable across languages.

**Current coverage** (real data from December 2026, 1,838 effects): 1,072 `stat` (58%), 52
`triggered` and 714 `text`. All 1,838 have the numbers per rank. New patterns can be
recognized in `src/parse/stats.rs` without changing the API format: a `text` effect only
gains fields.

## HTTP API

Port `DATA_WF_PORT` (default 8081).

| Method | Route | Description |
|---|---|---|
| GET | `/health` | Status and version |
| GET | `/mods` | List of mods (see the filters below) |
| GET | `/mods/{unique_name}` | One mod. `unique_name` goes without the leading slash: `/mods/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod` |
| GET | `/items`, `/items/{unique_name}` | Warframes, weapons and companions (see below) |
| GET | `/drops?for={unique_name}` | Where a warframe, weapon (with its parts) or mod drops |
| GET | `/drops?name={name}` | Where something drops, by its English name in the table, such as a relic (`Axi A1 Relic`) |
| GET | `/mastery?locale=` | Everything that gives mastery: `items` (with `mastery_xp`, `update`, `regions`, `parts` and `vaulted`), the star chart missions (`nodes`) and the game updates (`updates`, newest first) |
| GET | `/sync/status` | Last run, last successful run and current hash of each export |
| POST | `/sync` | Syncs now and returns the report. Answers `409` if one is already running. Requires `Authorization: Bearer <DATA_WF_ADMIN_TOKEN>` when the token is set. |

`GET /mods` filters:

| Parameter | Example | Effect |
|---|---|---|
| `q` | `q=serration` | Name contains (case-insensitive) |
| `type` | `type=primary` | Mod type (`PRIMARY`, `WARFRAME`, `MELEE`, `AURA`...) |
| `compat` | `compat=Rifle` | Compatibility (`compatName`) |
| `locale` | `locale=pt` | Language of the name, description and `level_stats` |
| `include_removed` | `include_removed=true` | Includes mods that left the game |
| `limit`, `offset` | `limit=50&offset=100` | Pagination (default 100, maximum 2000) |

Response:

```json
{
  "total": 1632, "limit": 100, "offset": 0,
  "items": [{
    "unique_name": "/Lotus/Upgrades/Mods/Rifle/WeaponDamageAmountMod",
    "name": "Serration", "type": "PRIMARY", "compat_name": "Rifle",
    "polarity": "madurai", "rarity": "uncommon", "base_drain": 4, "fusion_limit": 10,
    "is_exilus": false, "is_augment": false, "is_riven": false, "mod_set": null,
    "level_stats": [["+15% Damage"], "...", ["+165% Damage"]],
    "effects": [{ "kind": "stat", "stat": "damage", "unit": "percent", "...": "..." }],
    "updated_at": "2026-12-20T08:01:47Z", "removed_at": null
  }]
}
```

With another `locale`, such as `pt`, **`level_stats` comes translated**, for display, and
**`effects` stays in English**, with the keys and numbers for calculations. DE keeps most mod
names in English even in the `pt` export.

### Warframes, weapons and companions: `GET /items`

| Parameter | Example | Effect |
|---|---|---|
| `kind` | `kind=weapon` | `warframe`, `weapon` or `companion` |
| `category` | `category=primary` | `warframe`, `primary`, `secondary`, `melee` and the ones that cannot be built, such as `archwing`, `necramech`, `archgun`, `archmelee`, `companion` and `other` |
| `q` | `q=volt` | Name contains |
| `buildable` | `buildable=all` | Default `true`: only what you can make a build for. `false` returns the ones you cannot, and `all` returns everything |
| `locale`, `include_removed`, `limit`, `offset` | | Same as in `/mods` |

`GET /items/{unique_name}` returns one item. Each item has `unique_name`, `kind`,
`category`, `name`, `description`, `passive`, `mastery_req`, `buildable`, `image`, `stats`
and `abilities`.

- **Warframe:** `stats` has `health`, `shield_capacity`, `armor`, `energy_max` and
  `sprint_speed`. Abilities come in the requested language.
- **Weapon:** `stats` has:
  - `total_damage` and `damage` (damage by type: `impact`, `puncture`, `slash`, `heat`...);
  - `critical_chance`, `critical_multiplier` and `status_chance`;
  - `fire_rate`, `multishot`, `magazine_size` and `reload_time`;
  - `range`, `combo_duration` and the other melee stats;
  - `disposition` (riven disposition), `trigger`, `noise` and `max_rank` (30 or 40);
  - `weapon_class`: `rifle`, `shotgun`, `bow`, `sniper`, `pistol` or `melee`.
- **Weapon class:** DE does not publish it. It is worked out from the path (`/Shotgun/`,
  `Bow`, `Sniper`), from multishot ≥ 4 (shotguns) and from the variant's base weapon
  (`Kuva Hek` inherits from `Hek`). It tells which mods fit.
- **Buildable:** kitgun and zaw parts, Archwing and companion weapons and special items have
  `buildable = false`.

Mods and items have `image`, the official URL
(`https://content.warframe.com/PublicExport/<textureLocation>`).

### Drops: `GET /drops`

DE's table uses the English names. The service resolves `unique_name` to that name and
searches like this:
- **Warframe or weapon:** it takes the item and its parts (`Volt Prime Blueprint`,
  `Volt Prime Neuroptics Blueprint`...). It does not take the ones from another item with a
  longer name that starts the same way: `Braton` does not get `Braton Prime Stock`, which
  belongs to `Braton Prime`.
- **Mod:** by the exact name.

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

- **`chance`:** the chance of the item when the source drops something, in %.
- **`source_chance`:** for enemies, the chance of the enemy dropping something from that
  table. The final chance is `chance × source_chance / 100`, and the list is sorted by it.
- **`relic_available`:** for relics, whether it still drops in some mission. `false` means
  it is vaulted.
- **No drop:** items from the Market, the Dojo or vendors come back with `items: []`.
  `wiki` then has the acquisition text from the wiki, when there is one:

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

  In the other cases, `wiki` is `null`.
- **Limit:** up to 500 rows per query.

## Database

Its own schema, **`warframe`**, in Postgres. Only `data_warframe` writes to it. The
connection uses `search_path=warframe`, and the schema and migrations (`migrations/`) are
created when the service starts.

| Table | Content |
|---|---|
| `export_files` | Current hash of each export per language (change detection) |
| `raw_exports` | Raw JSON of the last 5 versions of each export/language |
| `mods` | Normalized mods (English), with `effects`, `level_stats` and `raw` |
| `mod_translations` | Name, description, `level_stats` and `effects` per language |
| `mod_sets` | Mod sets (e.g. Vigilante), with the effect per number of pieces |
| `items` | Normalized warframes, weapons and companions (English), with `stats`, `abilities` and `raw` |
| `item_translations` | Name, description, passive and abilities per language |
| `item_parts` | Blueprint and components of each item, with the count |
| `part_names` | Component names per language |
| `images` | Official image URL per `uniqueName` (from `ExportManifest`, ~20 thousand) |
| `drops` | Official drop table: section, source, rotation/refinement, item (English) and chances |
| `wiki_acquisition` | Acquisition text from the wiki for items with no drop: title, URL, revision read and paragraphs |
| `game_updates` | Game updates: name, number and date |
| `wiki_releases` | The update each item came out in, according to the wiki |
| `star_chart_nodes` | Missions and Junctions that give mastery: planet, type, level and XP |
| `item_regions` | Regions each item that gives mastery comes from |
| `sync_runs` | Sync history |

## Running it

```bash
mise run dev         # starts everything, including data_warframe ([data] in the output)
mise run data:dev    # data_warframe only (needs the infrastructure up)
mise run data:sync   # syncs once and prints the report as JSON
```

The binary also accepts the modes directly: `data_warframe serve` (default) or
`data_warframe sync`. Logs go to stderr, so the output of `sync` can go to another program
(`| jq`).

## Tests

- **Unit** (`src/**`): effect conversion (each format), normalization, index reading,
  configuration.
- **Integration** (`tests/`): a **fake DE** (`wiremock`) serves an LZMA index and a small
  slice of the real exports (`tests/fixtures/`), and a **real Postgres** gets a temporary
  database per test (`#[sqlx::test]`). They cover:
  - full sync (en + pt) and the behavior with no change, when nothing is downloaded;
  - a mod removed from the game;
  - fallback from `origin` to `content`;
  - a DE failure recorded in the history;
  - the lock against simultaneous syncs;
  - drop table: reading, unchanged page, invalid page that does not delete the data, and
    search by item, part, mod and relic (`tests/fixtures/droptables.html`);
  - wiki (a fake wiki with the MediaWiki API): only items with no drop, a page with no
    acquisition section, new revision, new extraction, wiki down and no drop table;
  - `GET /mastery`: update from the wiki modules, and region from the drops or the text;
  - every API route.

The integration tests need Postgres. `mise run tests` starts it first, through the
`infra:db` task, and CI does the same.

## Next steps

- Arcanes (`ExportRelicArcane`).
- Assembled modular weapons (kitgun, zaw) from their parts.
- Recognize more effect patterns (39% are still `text`).

# Armory sync

A local command that reads WoW: Forever characters from Blizzard's Battle.net API and writes JSON on disk. It is a separate tool. It does not change the roster site, GitHub Pages, the signup form, or the Google Sheet.

Forever has no public API document from Blizzard. The requests in this tool follow the notes at <https://mhuijskens.com/WoWForever/Api/> (last checked there on 2026-11-05, with later checks published by other people through 2026-12-01). This folder was written and tested with mocked responses only. The assumptions at the bottom still need a live call.

## What you need

- Node.js 18 or newer (22 is fine). No `npm install`. The tool has no dependencies.
- A Battle.net API client id and secret. The tool reads them from the environment. It does not read a `.env` file, and it will not take the secret as a command-line flag.

### Create the API client

1. Open <https://develop.battle.net/access/clients> and sign in with the Battle.net account that should own the client.
2. Create a client. Name it something like `Forever armory sync`.
3. The form asks for a redirect URL. Use `https://localhost`. This tool uses the client-credentials grant (an app token). It never opens a browser and never uses that redirect.
4. Copy the Client ID. Reveal the Client Secret and copy it. Battle.net shows the secret once. If you lose it, reset it on that same page. Do not put either value in the repo, in a screenshot, or in a GitHub Actions file.

Public character and guild profiles accept this app token. You do not need a player to log in.

## Run it on Windows PowerShell

Install Node if `node --version` fails:

```powershell
winget install OpenJS.NodeJS.LTS
```

Close PowerShell and open it again so `node` is on the path. Then:

```powershell
cd C:\path\to\wow-forever-guild-info\tools\armory-sync
node --version

$env:BLIZZARD_CLIENT_ID = "paste-client-id"
$env:BLIZZARD_CLIENT_SECRET = "paste-client-secret"

node src/cli.js --guild "Your Guild Name" --region us --out data
```

Those two `$env:` lines last for this PowerShell window only. They are not saved, and they are not written to disk. `.env.example` only lists the variable names. A file named `.env` in this folder is gitignored, but the tool still will not load it.

Other ways to choose characters:

```powershell
node src/cli.js --name "Daxan Windfury" --out data
node src/cli.js --name "Daxan Windfury" --name "Second Surname" --region eu --out data
node src/cli.js --names .\characters.txt --out data
```

`characters.txt` is one character per line, either `First Surname` or an existing slug such as `daxan-windfury`. Blank lines and lines starting with `#` are ignored. Notepad's UTF-8 BOM is fine.

`--guild` and `--name` / `--names` can be combined. Names are deduped by slug. `--region` is `us` (the default), `eu`, `kr`, or `tw`. `--concurrency` is how many API calls run at once (1–8, default 4).

Check the tool without credentials:

```powershell
node src/cli.js --help
node --test test/*.test.js
```

`node --test` uses mocked responses and does not call Battle.net.

If the id or secret is missing, the command stops before any network call:

```text
Missing Blizzard API credentials. Set BLIZZARD_CLIENT_ID and BLIZZARD_CLIENT_SECRET ...
```

## What gets written

Everything goes under `--out` (default `data`, next to where you ran the command). Run it from `tools/armory-sync` so that folder's `.gitignore` covers `data/` and `.env`. Delete the output folder yourself when you want a clean pull. A later run overwrites files it writes and leaves stale character folders in place.

| File | Contents |
| --- | --- |
| `data/characters.json` | One normalized record per character: class, race, level, faction, guild and numeric rank, item level, spec and talents, professions with skill, max, and recipes, key gear, and last login. Characters the API does not publish are in this list with status `not found / under level 10`. |
| `data/professions.json` | The same shape as `data/professions.sample.json` on the professions prototype branch: `skillCap`, the profession catalog, and `members[]` with `name`, `class`, and `crafts[]` (`id`, `skill`, optional `specialization`, optional `notable`, `recipes`). `sample` is omitted, which is the shape that file's notes describe for real data. The prototype page still refuses a file unless `sample` is true, so this output does not load there until that check is removed on purpose. |
| `data/run.json` | Region, namespace, time, and counts for the run. |
| `data/raw/guilds/<slug>/profile.json` | Raw guild document. |
| `data/raw/guilds/<slug>/roster.json` | Raw roster, including members under level 10. |
| `data/raw/characters/<slug>/profile.json` | Raw character profile. |
| `data/raw/characters/<slug>/*.json` | One raw file for each sub-document that returned JSON. |
| `data/raw/characters/<slug>/manifest.json` | Which files were saved, and which sub-documents returned 404. |

Key gear is the equipped combat slots (head through ranged). Shirt, tabard, and ammo stay in the raw equipment file only.

A profile 404 does not stop the run. The guild roster is still fetched for members under level 10, because the roster can be hours behind a level-up, and the profile is requested anyway. If that profile 404s, the character is listed as `not found / under level 10`. The same status is used when the name was typed by hand, because a 404 is also what Blizzard returns under level 10. The `detail` string says when the roster level was already under 10, and when the roster listed them at 10 or higher (logout lag, or Battle.net privacy hiding the profile).

A sub-document 404 (often character media, or hunter pets on a non-hunter) is recorded on that character and in the manifest. The character is still `ok`. If a request still fails after retries, the files written so far are kept and the process exits with code 1.

Do not commit `data/`. It is a copy of real guild characters.

## How polite the client is

- At most `--concurrency` requests in flight (default 4).
- `429` and `502`/`503`/`504`/`500` retry with exponential backoff. A `Retry-After` header is honored.
- One app token is cached in memory until shortly before `expires_in`. It is not written to disk. A later `401` fetches one new token and retries that call once.
- The token request is `POST https://oauth.battle.net/token` with HTTP Basic auth and `grant_type=client_credentials`.

## API calls

Default region `us` uses `https://us.api.blizzard.com` and the namespace `profile-forever-us`. `eu` uses `eu.api.blizzard.com`, `profile-forever-eu`, and locale `en_GB`. `kr` and `tw` are accepted the same way (`ko_KR`, `zh_TW`). Override the locale with `--locale` if you need to.

There is no realm in the path.

- Character: `GET /profile/wow/character/{first}-{surname}`
- Sub-documents: `equipment`, `statistics`, `specializations`, `professions`, `achievements`, `achievements/statistics`, `titles`, `reputations`, `quests`, `quests/completed`, `collections`, `collections/mounts`, `collections/pets`, `collections/toys`, `collections/heirlooms`, `encounters`, `encounters/dungeons`, `encounters/raids`, `pvp-summary`, `appearance`, `status`, `character-media`, `hunter-pets`
- Guild: `GET /data/wow/guild/{slug}` and `GET /data/wow/guild/{slug}/roster`

`soulbinds` is not requested. The public notes say that route is a 404. The static namespace (`static-forever-us`, professions and recipes) is not crawled. Recipe names are taken from the character professions document, which includes them.

Character slugs are the first name and the rest of the name, lowercased, with spaces turned into hyphens (`Daxan Windfury` becomes `daxan-windfury`, `Edwin Van Cleef` becomes `edwin-van-cleef`). Apostrophes are kept and percent-encoded. Guild slugs are the whole name, lowercased, with spaces as hyphens (`Legends of Azeroth` becomes `legends-of-azeroth`).

## Professions file

`professions.json` is for the prototype on branch `cursor/professions-prototype-cce6` (PR #14), later, not from this branch.

- Catalog ids match that sample: `alchemy`, `blacksmithing`, `enchanting`, `engineering`, `herbalism`, `leatherworking`, `mining`, `skinning`, `tailoring`, `cooking`, `firstaid`, `fishing`.
- `skill` is the current rank's `skill_points`. `max` (the rank cap, often 75, 150, 225, or 300) is kept on `characters.json` only. The page file has no `max` field, matching the sample.
- Specialization strings are mapped onto the labels that page filters on (`Gnomish Engineer` becomes `Gnomish Engineering`, `Master Swordsmith` becomes `Weaponsmith (Swords)`, and the leatherworking and blacksmith names pass through). An unknown API name is kept as-is.
- `notable` is not an API field. `Transmute` and `Flask` are added when a recipe name matches, so those filters on the prototype have something to read.
- A craft with skill 0 is stored on the character summary and left out of `professions.json`, because that page ignores skills below 1.
- A profession outside the twelve (for example Poisons) is added to the catalog. The current prototype only displays the twelve ids it already knows.

## Scheduled runs

Nothing in this repo runs the tool automatically. `examples/armory-sync.example.yml` is a disabled example with `if: false`. GitHub only runs workflows under `.github/workflows/` at the repository root. Moving it there, removing `if: false`, and adding a schedule all need maintainer approval, plus Actions secrets for the client id and secret.

## Assumptions that need a live check

These match the public notes and mocked fixtures. They are not confirmed against this guild's characters.

1. Guild profile and roster are `/data/wow/guild/{slug}` and `/data/wow/guild/{slug}/roster` on `profile-forever-{region}`, with no realm segment. A 404 means the slug or region is wrong. There is no guild search in the API.
2. Guild names are one slug per region. The ruleset is a field on the guild, not part of the path. This tool cannot choose among two rulesets if they ever shared a slug.
3. Punctuation in a guild or character name may not match Blizzard's slug. The usual miss is an apostrophe or an accent. If a name 404s, try the slug shown on the official armory URL.
4. `kr` and `tw` hosts are accepted. The public notes had not tried real character names there. China is not supported.
5. Profession skill is one tier in the static data ("one skill tier per profession"). If a profile returns several tiers, the open tier (skill below its max) is treated as the current rank. Recipes are the union of `known_recipes` names from every tier. A recipe that has an id and no name is kept in the raw JSON and dropped from the normalized recipe list.
6. Specialization labels above are a guess from classic spell names (`Gnomish Engineer` has been described in print). A live character with a specialization will show the raw string in `raw/characters/<slug>/professions.json` if the mapping is wrong.
7. Talent rank is read from `talent_rank` on each chosen talent inside `specialization_groups` (the classic dual-spec shape). If a live document uses a different field, `rank` is null and the raw specializations file still has the original JSON. The active spec name is the tree in the active group with the most points spent.
8. `average_item_level` and `equipped_item_level` are both optional. The summary's `itemLevel` uses equipped when it is present, otherwise average. Some characters have gear and neither number.
9. `last_login_timestamp` is treated as epoch milliseconds, which is what retail and the Forever notes use.
10. A 404 cannot distinguish "under level 10", "has not logged out since 10", and "Community Sites and Apps is off". All three are reported as `not found / under level 10`.
11. Roster rank is a number. Rank names are not in the API. Rank 0 is the guild master in the public notes.
12. Profiles update on logout. The roster can be a few hours behind.
13. Class names for not-found roster rows come from classic class ids (1 Warrior through 11 Druid, no id 6 or 10). A new id would leave `class` null and keep `classId`.

# Professions prototype

`professions.html` is a static preview of a guild profession board. It reads `data/professions.sample.json` in the browser. The characters, skills, and recipes in that file are fictional. The page says **Sample data, prototype** for that reason.

This does not change signup, the Google Form, or the roster sheet. It does not submit anything. Real professions are not collected yet.

The public page shape, if a later change wires real data, is the sample file with `sample` removed: a skill cap, the profession catalog, and one object per character (`name`, `class`, `crafts[]` with `id`, `skill`, optional `specialization`, optional `notable` tags, and `recipes`). Discord names and notes are not part of that object. The loader refuses to render a file that includes them.

## What the prototype shows

- All nine classic primary professions, plus Cooking, First Aid, and Fishing. Each card shows how many example characters have it and their skills out of 300.
- A member list with character, class (class colors), profession 1, profession 2, and notable recipes or specializations. It sorts and filters.
- Search across recipe and item names. Lionheart Helm is one armorsmith. Arcanite Reaper is every maxed blacksmith in the sample. Transmute and Flask are alchemy tags, not a profession specialization.
- The same slide-out panel as the roster heatmap: a profession card lists who has it, a name lists that character’s crafts, and a recipe lists who can make it.

Specializations in the sample follow classic rules: Armorsmith or one Weaponsmith path (swords, axes, or hammers), Gnomish or Goblin Engineering, and Dragonscale, Elemental, or Tribal Leatherworking. A character has at most one of those.

## Collecting real data later

Do not add profession fields to the live form until the questions below are settled. Two backends exist, and only one of them is live.

### Stay on signup (what the site uses today)

`signup.html` posts to the existing Google Form. Entry ids live in `ENTRY` in `signup.js`. A human would add the new questions in the form editor, then someone would copy the new entry ids into `ENTRY` and append matching inputs to the signup page. Do not send test submissions, including automated ones.

Suggested fields, all optional so a roster update is not blocked on professions:

- Profession 1 and profession 2, each a select of the nine primaries. They must differ. Blank means “not listed.”
- Skill for each, a whole number from 1 to 300. Blank means not listed, not zero.
- Specialization, shown only when that profession has one. Blacksmithing: Armorsmith, Weaponsmith (Swords), Weaponsmith (Axes), Weaponsmith (Hammers). Engineering: Gnomish or Goblin. Leatherworking: Dragonscale, Elemental, or Tribal. One specialization per profession.
- Notable recipes: checkboxes of a curated classic list (flasks, Transmute: Arcanite, raid crafts, the enchants officers actually ask for), stored as the exact item name the search box uses. One short optional “other recipe” line can exist, but search should use the curated names.
- Cooking, First Aid, and Fishing skills, same 1–300 rule, plus a few curated foods, bandages, and notable catches.

The roster page’s public sheet query lists columns and skips Discord and Notes. New profession columns should be appended to the right of the current Roster range and then added to that query by name. Do not add Discord, Notes, a link to the sheet, or a raider cap to the public page. Character name stays the key, the same way a second signup updates a row today.

`app.js` would grow a professions reader, or `professions.js` would fetch those columns the way `DATA_URL` currently fetches the sample file. Until that query exists, leave `DATA_URL` pointed at the sample file.

### If the guild moves to the Cloudflare draft instead

[Draft PR #12](https://github.com/callmesmithy117/wow-forever-guild-info/pull/12) (`cursor/cloudflare-oauth-backend-e8e5`) is a parallel Workers + D1 backend. It is not deployed, and this prototype does not stack on it or change it.

That schema has `raiders` and `raider_availability` only. Professions would be a later migration on that branch, still unreleased, for example `migrations/0002_professions.sql`:

- `raider_professions (raider_id, profession, skill, specialization)` with skill checked from 1 to 300, one row per profession, cascading delete with the character.
- `raider_recipes (raider_id, profession, recipe)` for the curated names.

`PublicRaider` in `src/db/types.ts` would gain a `crafts` array in the same shape as the sample file. `GET /api/roster` (or a sibling `GET /api/professions`) would return it. Discord ids and notes stay on the officer-only payload, which is already how that draft treats them. Validation belongs in `src/core/validate.ts`, next to the existing raider checks: two different primaries, specialization only when that profession has one, recipes only from the curated list.

The static page would then change `DATA_URL` to that API. The sample file can stay in the repo as the empty-state demo until the API is actually up.

Build that migration on the D1 branch only after someone decides the draft is the roster’s future. Do not deploy it from here.

Pick one backend when the fields are agreed. The checkbox list and the JSON shape should be the same either way, so the page does not care which one wins.

## Open questions

- Is the cap definitely 300? This server is classic-era. A later expansion would change the cap, the specialization list, and the recipe checkboxes together.
- Curated checkboxes, or free text? Free text makes “lionheart” and “Lionheart Helm” miss each other. Checkboxes stay searchable and get out of date when someone learns a new raid recipe. A curated list plus one unscored “other” line is the compromise this page is shaped for.
- How large is the curated list? The sample only includes raid crafts, spec exclusives, and a few gathering targets (Black Lotus, Rich Thorium, Devilsaur, Stonescale Eel). A full profession book is a different page.
- Are gathering nodes in or out? Herbalism, Mining, Skinning, and Fishing have no recipes. The sample stores a few notable nodes in the same `recipes` array so search still finds them. A real form might only ask for skill on those four.
- Who can edit? The working assumption is the player, on their own character, the same as a roster update. Officers would not get a second editor in the first version.
- Alts: one row per character name, professions on that character, not on the Discord account. That matches both the sheet and the D1 `raiders` table.
- Required or optional? Optional avoids blocking signup. The overview then has to keep treating “missing” as “not listed,” which this page already does for secondaries.
- Weaponsmith paths: three values (swords, axes, hammers), not a single Weaponsmith flag. The filter still groups them under Weaponsmith.

"use strict";

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { BlizzardClient } from "../src/blizzard.js";
import { CHARACTER_DOCUMENTS } from "../src/documents.js";
import { NOT_FOUND_STATUS } from "../src/normalize.js";
import { syncAll } from "../src/sync.js";
import { writeOutput } from "../src/write.js";
import { isTokenCall, jsonResponse, scriptedFetch, tokenResponse } from "./helpers.js";

const SECRET = "super-secret-value";
const TOKEN = "test-token-value";

function profile() {
  return {
    id: 528138,
    name: "Daxan",
    surname: "Windfury",
    name_search: "Daxan Windfury",
    faction: { type: "HORDE", name: "Horde" },
    race: { name: "Tauren", id: 6 },
    character_class: { name: "Shaman", id: 7 },
    level: 60,
    guild: { name: "Legends of Azeroth", id: 79103, slug: "legends-of-azeroth" },
    ruleset: { name: "Normal", id: 2 },
    last_login_timestamp: 1762334100000,
    equipped_item_level: 60,
    average_item_level: 62,
  };
}

function documentsFor(pathname) {
  if (pathname.endsWith("/professions")) {
    return {
      primaries: [
        {
          profession: { name: "Blacksmithing", id: 164 },
          specialization: { name: "Armorsmith" },
          tiers: [
            {
              skill_points: 300,
              max_skill_points: 300,
              tier: { name: "Artisan Blacksmithing", id: 2477 },
              known_recipes: [
                { id: 16729, name: "Lionheart Helm" },
                { id: 16988, name: "Titanic Leggings" },
              ],
            },
          ],
        },
      ],
      secondaries: [
        {
          profession: { name: "Cooking", id: 185 },
          tiers: [
            {
              skill_points: 240,
              max_skill_points: 300,
              tier: { name: "Artisan Cooking", id: 2548 },
              known_recipes: [{ id: 13927, name: "Grilled Squid" }],
            },
          ],
        },
      ],
    };
  }
  if (pathname.endsWith("/specializations")) {
    return {
      specialization_groups: [
        {
          is_active: true,
          specializations: [
            {
              specialization_name: "Elemental",
              spent_points: 31,
              talents: [
                {
                  talent: { name: "Convection", id: 564 },
                  talent_rank: 5,
                  spell_tooltip: {
                    spell: { name: "Convection", id: 16039 },
                    description: "Reduces mana cost.",
                    cast_time: "Passive",
                  },
                },
              ],
            },
          ],
        },
      ],
    };
  }
  if (pathname.endsWith("/equipment")) {
    return {
      equipped_items: [
        {
          item: { id: 12640 },
          slot: { type: "HEAD", name: "Head" },
          quality: { type: "EPIC", name: "Epic" },
          name: "Lionheart Helm",
          level: { value: 61, display_string: "Item Level 61" },
        },
      ],
    };
  }
  if (pathname.endsWith("/character-media") || pathname.endsWith("/hunter-pets")) {
    return null;
  }
  return { href: pathname };
}

function guildApi() {
  return scriptedFetch((call) => {
    if (isTokenCall(call)) return tokenResponse();
    const url = new URL(call.url);
    assert.equal(url.searchParams.get("namespace"), "profile-forever-us");
    assert.equal(url.searchParams.get("locale"), "en_US");
    if (url.pathname === "/data/wow/guild/legends-of-azeroth") {
      return jsonResponse(200, {
        id: 79103,
        name: "Legends of Azeroth",
        faction: { type: "HORDE", name: "Horde" },
        member_count: 2,
        slug: "legends-of-azeroth",
        ruleset: { name: "Normal", id: 2 },
        name_search: "Legends of Azeroth",
      });
    }
    if (url.pathname === "/data/wow/guild/legends-of-azeroth/roster") {
      return jsonResponse(200, {
        members: [
          {
            character: {
              name: "Daxan",
              surname: "Windfury",
              slug: "daxan-windfury",
              id: 528138,
              level: 60,
              playable_class: { id: 7 },
              playable_race: { id: 6 },
              faction: { type: "HORDE" },
            },
            rank: 0,
          },
          {
            character: {
              name: "Epira",
              surname: "Wobbletotem",
              slug: "epira-wobbletotem",
              id: 630985,
              level: 2,
              playable_class: { id: 7 },
              playable_race: { id: 2 },
              faction: { type: "HORDE" },
            },
            rank: 3,
          },
        ],
      });
    }
    if (url.pathname === "/profile/wow/character/epira-wobbletotem") {
      return jsonResponse(404, { code: 404, detail: "Not Found" });
    }
    if (url.pathname === "/profile/wow/character/daxan-windfury") {
      return jsonResponse(200, profile());
    }
    if (url.pathname.startsWith("/profile/wow/character/daxan-windfury/")) {
      const body = documentsFor(url.pathname);
      if (body == null) return jsonResponse(404, { code: 404, detail: "Not Found" });
      return jsonResponse(200, body);
    }
    return jsonResponse(500, { detail: `unexpected ${url.pathname}` });
  });
}

test("guild sync saves raw JSON, a summary, and under-10 characters", async () => {
  const api = guildApi();
  const client = new BlizzardClient({
    region: "us",
    clientId: "client-id",
    clientSecret: SECRET,
    fetch: api.fetch,
    sleep: async () => {},
    concurrency: 4,
  });
  const result = await syncAll({ client, guilds: ["Legends of Azeroth"], names: [] });
  const dir = await mkdtemp(path.join(tmpdir(), "armory-sync-"));
  try {
    const written = await writeOutput(dir, result);
    assert.equal(written.counts.found, 1);
    assert.equal(written.counts.notFound, 1);
    assert.equal(written.counts.errors, 0);
    const characters = JSON.parse(await readFile(path.join(dir, "characters.json"), "utf8"));
    const epira = characters.characters.find((row) => row.slug === "epira-wobbletotem");
    const daxan = characters.characters.find((row) => row.slug === "daxan-windfury");
    assert.equal(epira.status, NOT_FOUND_STATUS);
    assert.equal(epira.level, 2);
    assert.equal(epira.class, "Shaman");
    assert.equal(epira.guild.rank, 3);
    assert.match(epira.detail, /level 2/);
    assert.equal(daxan.status, "ok");
    assert.equal(daxan.class, "Shaman");
    assert.equal(daxan.race, "Tauren");
    assert.equal(daxan.level, 60);
    assert.equal(daxan.faction, "Horde");
    assert.equal(daxan.guild.name, "Legends of Azeroth");
    assert.equal(daxan.guild.rank, 0);
    assert.equal(daxan.itemLevel, 60);
    assert.equal(daxan.spec.name, "Elemental");
    assert.equal(daxan.spec.talents[0].name, "Convection");
    assert.equal(daxan.spec.talents[0].rank, 5);
    assert.equal(daxan.professions[0].id, "blacksmithing");
    assert.equal(daxan.professions[0].skill, 300);
    assert.equal(daxan.professions[0].max, 300);
    assert.equal(daxan.professions[0].recipes[0].name, "Lionheart Helm");
    assert.equal(daxan.keyGear[0].name, "Lionheart Helm");
    assert.equal(daxan.lastLogin, "2025-11-05T09:15:00.000Z");
    assert.ok(daxan.missingDocuments.some((row) => row.document === "character-media"));

    const professions = JSON.parse(await readFile(path.join(dir, "professions.json"), "utf8"));
    assert.equal(professions.sample, undefined);
    assert.equal(professions.members.length, 1);
    assert.equal(professions.members[0].name, "Daxan Windfury");
    assert.equal(professions.members[0].class, "Shaman");
    const blacksmithing = professions.members[0].crafts.find((craft) => craft.id === "blacksmithing");
    assert.equal(blacksmithing.skill, 300);
    assert.equal(blacksmithing.specialization, "Armorsmith");
    assert.deepEqual(blacksmithing.recipes, ["Lionheart Helm", "Titanic Leggings"]);
    assert.deepEqual(Object.keys(blacksmithing).sort(), ["id", "recipes", "skill", "specialization"]);

    const rawProfile = JSON.parse(
      await readFile(path.join(dir, "raw", "characters", "daxan-windfury", "profile.json"), "utf8"),
    );
    assert.equal(rawProfile.id, 528138);
    const manifest = JSON.parse(
      await readFile(path.join(dir, "raw", "characters", "daxan-windfury", "manifest.json"), "utf8"),
    );
    assert.equal(manifest.documents["character-media"], null);
    assert.equal(manifest.documents.professions, "professions.json");
    for (const document of CHARACTER_DOCUMENTS) {
      assert.ok(Object.hasOwn(manifest.documents, document), document);
    }
    const roster = JSON.parse(
      await readFile(path.join(dir, "raw", "guilds", "legends-of-azeroth", "roster.json"), "utf8"),
    );
    assert.equal(roster.members.length, 2);

    const dumped = await readFile(path.join(dir, "characters.json"), "utf8");
    assert.equal(dumped.includes(SECRET), false);
    assert.equal(dumped.includes(TOKEN), false);
    assert.equal(api.calls.filter(isTokenCall).length, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a roster slug with path characters is not requested or stored", async () => {
  const api = scriptedFetch((call) => {
    if (isTokenCall(call)) return tokenResponse();
    const url = new URL(call.url);
    assert.equal(url.pathname.includes(".."), false);
    if (url.pathname === "/data/wow/guild/safe-guild") {
      return jsonResponse(200, { id: 1, name: "Safe Guild", slug: "../nope", member_count: 2 });
    }
    if (url.pathname === "/data/wow/guild/safe-guild/roster") {
      return jsonResponse(200, {
        members: [
          {
            character: {
              name: "Epira",
              surname: "Wobbletotem",
              slug: "../../epira",
              level: 2,
              playable_class: { id: 7 },
              faction: { type: "HORDE" },
            },
            rank: 1,
          },
          { character: { slug: "../only", level: 4 }, rank: 2 },
        ],
      });
    }
    if (url.pathname === "/profile/wow/character/epira-wobbletotem") {
      return jsonResponse(404, { code: 404, detail: "Not Found" });
    }
    return jsonResponse(500, { detail: url.pathname });
  });
  const client = new BlizzardClient({
    region: "us",
    clientId: "id",
    clientSecret: "secret",
    fetch: api.fetch,
    sleep: async () => {},
  });
  const result = await syncAll({ client, guilds: ["Safe Guild"], names: [] });
  assert.equal(result.guilds[0].summary.slug, "safe-guild");
  assert.deepEqual(result.guilds[0].summary.skippedMembers, ["(unnamed roster member)"]);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].character.slug, "epira-wobbletotem");
  assert.equal(result.rows[0].character.status, NOT_FOUND_STATUS);
});

test("a missing guild is a clear error", async () => {
  const api = scriptedFetch((call) => {
    if (isTokenCall(call)) return tokenResponse();
    return jsonResponse(404, { code: 404, detail: "Not Found" });
  });
  const client = new BlizzardClient({
    region: "us",
    clientId: "id",
    clientSecret: "secret",
    fetch: api.fetch,
    sleep: async () => {},
  });
  await assert.rejects(
    () => syncAll({ client, guilds: ["Missing Guild"], names: [] }),
    /Guild "Missing Guild" was not found at \/data\/wow\/guild\/missing-guild/,
  );
});

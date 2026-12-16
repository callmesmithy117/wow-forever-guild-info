"use strict";

import assert from "node:assert/strict";
import test from "node:test";

import { NOT_FOUND_STATUS, normalizeCharacter, normalizeProfessions, toProfessionsFile } from "../src/normalize.js";
import { PROFESSION_CATALOG } from "../src/professions.js";

const professionsDocument = {
  primaries: [
    {
      profession: { name: "Engineering", id: 202 },
      specialization: { name: "Gnomish Engineer" },
      tiers: [
        {
          skill_points: 75,
          max_skill_points: 75,
          tier: { name: "Apprentice", id: 1 },
          known_recipes: [{ id: 1, name: "Rough Blasting Powder" }],
        },
        {
          skill_points: 40,
          max_skill_points: 150,
          tier: { name: "Journeyman", id: 2 },
          known_recipes: [
            { id: 2, name: "Gnomish Battle Chicken" },
            { id: 2, name: "Gnomish Battle Chicken" },
          ],
        },
      ],
    },
    {
      profession: { name: "Alchemy", id: 171 },
      tiers: [
        {
          skill_points: 300,
          max_skill_points: 300,
          tier: { name: "Artisan", id: 4 },
          known_recipes: [
            { id: 11, name: "Transmute: Arcanite" },
            { id: 10, name: "Flask of the Titans" },
            { id: 12, name: null },
          ],
        },
      ],
    },
  ],
  secondaries: [
    {
      profession: { name: "Cooking", id: 185 },
      tiers: [{ skill_points: 0, max_skill_points: 75, known_recipes: [] }],
    },
    {
      profession: { name: "First Aid", id: 129 },
      skill_points: 150,
      max_skill_points: 150,
    },
    {
      profession: { name: "Poisons", id: 40 },
      skill_points: 300,
      max_skill_points: 300,
      known_recipes: [{ id: 99, name: "Instant Poison VI" }],
    },
  ],
};

test("professions use the open rank, map specs, and keep recipe names", () => {
  const rows = normalizeProfessions(professionsDocument);
  const engineering = rows.find((row) => row.id === "engineering");
  assert.equal(engineering.skill, 40);
  assert.equal(engineering.max, 150);
  assert.equal(engineering.specialization, "Gnomish Engineering");
  assert.deepEqual(
    engineering.recipes.map((recipe) => recipe.name),
    ["Gnomish Battle Chicken", "Rough Blasting Powder"],
  );
  const alchemy = rows.find((row) => row.id === "alchemy");
  assert.equal(alchemy.skill, 300);
  assert.equal(alchemy.max, 300);
  const firstAid = rows.find((row) => row.id === "firstaid");
  assert.equal(firstAid.skill, 150);
  assert.equal(firstAid.max, 150);
  assert.equal(firstAid.kind, "secondary");
});

test("character summary and professions file match the sample shape", () => {
  const character = normalizeCharacter({
    slug: "daxan-windfury",
    profile: {
      id: 528138,
      name: "Daxan",
      surname: "Windfury",
      name_search: "Daxan Windfury",
      faction: { type: "HORDE", name: "Horde" },
      race: { name: "Tauren", id: 6 },
      character_class: { name: "Shaman", id: 7 },
      level: 60,
      experience: 0,
      guild: { name: "Legends of Azeroth", id: 79103, slug: "legends-of-azeroth" },
      ruleset: { name: "Normal", id: 2 },
      last_login_timestamp: 1762334100000,
      average_item_level: 62,
    },
    documents: {
      professions: professionsDocument,
      specializations: {
        specialization_groups: [
          {
            is_active: true,
            specializations: [
              {
                specialization_name: "Elemental",
                specialization: { name: "Elemental", id: 262 },
                spent_points: 31,
                talents: [
                  {
                    talent: { name: "Convection", id: 564 },
                    talent_rank: 5,
                    spell_tooltip: {
                      spell: { name: "Convection", id: 16039 },
                      description: "Reduces the mana cost of your Shock spells.",
                      cast_time: "Passive",
                    },
                  },
                ],
              },
              { specialization_name: "Enhancement", spent_points: 20, talents: [] },
            ],
          },
          {
            is_active: false,
            specializations: [{ specialization_name: "Restoration", spent_points: 30, talents: [] }],
          },
        ],
      },
      equipment: {
        equipped_items: [
          {
            item: { id: 12640 },
            slot: { type: "HEAD", name: "Head" },
            quality: { type: "EPIC", name: "Epic" },
            name: "Lionheart Helm",
            level: { value: 61, display_string: "Item Level 61" },
            enchantments: [{ display_string: "+8 Strength", enchantment_id: 1, enchantment_slot: { id: 0 } }],
          },
          {
            item: { id: 1 },
            slot: { type: "BODY", name: "Shirt" },
            quality: { type: "COMMON", name: "Common" },
            name: "Recruit's Shirt",
            level: { value: 1 },
          },
          {
            item: { id: 99 },
            slot: { type: "AMMO", name: "Ammo" },
            quality: { type: "COMMON", name: "Common" },
            name: "Solid Shot",
          },
        ],
      },
    },
    roster: { rank: 0, level: 60 },
    guild: null,
  });

  assert.equal(character.class, "Shaman");
  assert.equal(character.race, "Tauren");
  assert.equal(character.level, 60);
  assert.equal(character.faction, "Horde");
  assert.equal(character.guild.name, "Legends of Azeroth");
  assert.equal(character.guild.rank, 0);
  assert.equal(character.itemLevel, 62);
  assert.equal(character.equippedItemLevel, null);
  assert.equal(character.lastLogin, "2025-11-05T09:15:00.000Z");
  assert.equal(character.spec.name, "Elemental");
  assert.equal(character.spec.talents[0].rank, 5);
  assert.equal(character.spec.talents[0].tree, "Elemental");
  assert.equal(character.spec.inactive[0].name, "Restoration");
  assert.deepEqual(character.keyGear.map((item) => item.name), ["Lionheart Helm"]);
  assert.equal(character.keyGear[0].enchant, "+8 Strength");

  const hidden = {
    status: NOT_FOUND_STATUS,
    slug: "epira-wobbletotem",
    name: "Epira Wobbletotem",
    level: 2,
    class: "Shaman",
  };
  const page = toProfessionsFile([character, hidden]);
  assert.equal(page.skillCap, 300);
  assert.equal("sample" in page, false);
  assert.deepEqual(
    page.professions.slice(0, PROFESSION_CATALOG.length).map((profession) => profession.id),
    PROFESSION_CATALOG.map((profession) => profession.id),
  );
  assert.deepEqual(page.professions.at(-1), { id: "poisons", name: "Poisons", kind: "secondary" });
  assert.equal(page.members.length, 1);
  assert.deepEqual(Object.keys(page.members[0]).sort(), ["class", "crafts", "name"]);
  const alchemy = page.members[0].crafts.find((craft) => craft.id === "alchemy");
  assert.deepEqual(alchemy.notable, ["Transmute", "Flask"]);
  assert.deepEqual(alchemy.recipes, ["Flask of the Titans", "Transmute: Arcanite"]);
  const engineering = page.members[0].crafts.find((craft) => craft.id === "engineering");
  assert.equal(engineering.specialization, "Gnomish Engineering");
  assert.equal(page.members[0].crafts.some((craft) => craft.id === "cooking"), false);
  assert.equal(page.members[0].class, "Shaman");
});

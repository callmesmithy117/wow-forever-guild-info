"use strict";

import {
  PROFESSION_CATALOG,
  SKILL_CAP,
  catalogWithExtras,
  notableTags,
  professionIdentity,
  specializationLabel,
} from "./professions.js";
import { displayNameFromSlug } from "./slug.js";

export const NOT_FOUND_STATUS = "not found / under level 10";

// Classic class ids. Forever's public notes list the same nine classes.
// Used only when a guild roster row has an id and no profile name.
const CLASS_BY_ID = new Map([
  [1, "Warrior"],
  [2, "Paladin"],
  [3, "Hunter"],
  [4, "Rogue"],
  [5, "Priest"],
  [7, "Shaman"],
  [8, "Mage"],
  [9, "Warlock"],
  [11, "Druid"],
]);

const FACTION_BY_TYPE = new Map([
  ["HORDE", "Horde"],
  ["ALLIANCE", "Alliance"],
]);

const KEY_SLOTS = Object.freeze([
  "HEAD",
  "NECK",
  "SHOULDER",
  "BACK",
  "CHEST",
  "ROBE",
  "WRIST",
  "HANDS",
  "WAIST",
  "LEGS",
  "FEET",
  "FINGER_1",
  "FINGER_2",
  "TRINKET_1",
  "TRINKET_2",
  "MAIN_HAND",
  "OFF_HAND",
  "RANGED",
]);

const SLOT_RANK = new Map(KEY_SLOTS.map((slot, index) => [slot, index]));

function numberOrNull(value) {
  return Number.isFinite(value) ? value : null;
}

function text(value) {
  const trimmed = String(value ?? "").trim();
  return trimmed || null;
}

export function classNameFromId(id) {
  return CLASS_BY_ID.get(id) || null;
}

function factionName(faction) {
  if (!faction) return null;
  return text(faction.name) || FACTION_BY_TYPE.get(faction.type) || text(faction.type);
}

function loginFields(timestamp) {
  const raw = numberOrNull(timestamp);
  if (raw == null) return { lastLogin: null, lastLoginTimestamp: null };
  // Retail and the Forever notes use epoch milliseconds. A value small enough
  // to be seconds is scaled so a short fixture still becomes a real date.
  const ms = raw < 1e12 ? raw * 1000 : raw;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return { lastLogin: null, lastLoginTimestamp: raw };
  return { lastLogin: date.toISOString(), lastLoginTimestamp: raw };
}

function talentRank(talent) {
  if (Number.isFinite(talent?.talent_rank)) return talent.talent_rank;
  if (Number.isFinite(talent?.rank)) return talent.rank;
  return null;
}

function summarizeTree(tree) {
  const talents = [];
  for (const talent of tree?.talents || []) {
    const name = text(talent?.talent?.name) || text(talent?.spell_tooltip?.spell?.name);
    if (!name) continue;
    talents.push({
      name,
      id: numberOrNull(talent?.talent?.id ?? talent?.spell_tooltip?.spell?.id),
      rank: talentRank(talent),
    });
  }
  const spent = numberOrNull(tree?.spent_points);
  return {
    name: text(tree?.specialization_name) || text(tree?.specialization?.name) || "Unknown",
    id: numberOrNull(tree?.specialization?.id),
    spentPoints: spent != null ? spent : talents.reduce((sum, talent) => sum + (talent.rank || 0), 0),
    talents,
  };
}

function primaryTree(trees) {
  return trees.slice().sort((a, b) => (b.spentPoints || 0) - (a.spentPoints || 0))[0] || null;
}

export function normalizeSpecializations(document) {
  if (!document || typeof document !== "object") return null;
  if (Array.isArray(document.specialization_groups) && document.specialization_groups.length) {
    const groups = document.specialization_groups.map((group) => ({
      active: Boolean(group.is_active),
      trees: (group.specializations || []).map(summarizeTree),
    }));
    const active = groups.find((group) => group.active) || groups[0];
    const main = primaryTree(active.trees);
    return {
      name: main?.name || null,
      trees: active.trees,
      talents: active.trees.flatMap((tree) =>
        tree.talents.map((talent) => ({ tree: tree.name, name: talent.name, id: talent.id, rank: talent.rank })),
      ),
      inactive: groups
        .filter((group) => group !== active)
        .map((group) => ({
          name: primaryTree(group.trees)?.name || null,
          trees: group.trees,
        })),
    };
  }
  if (Array.isArray(document.specializations) && document.specializations.length) {
    const trees = document.specializations.map((spec) =>
      summarizeTree({
        specialization_name: spec.specialization_name || spec.specialization?.name,
        specialization: spec.specialization,
        talents: spec.talents || [],
        spent_points: spec.spent_points,
      }),
    );
    const main = primaryTree(trees);
    return {
      name: text(document.active_specialization?.name) || main?.name || null,
      trees,
      talents: trees.flatMap((tree) =>
        tree.talents.map((talent) => ({ tree: tree.name, name: talent.name, id: talent.id, rank: talent.rank })),
      ),
      inactive: [],
    };
  }
  return null;
}

function currentTier(tiers) {
  if (!Array.isArray(tiers) || !tiers.length) return null;
  const ranked = tiers.filter((tier) => Number.isFinite(tier?.skill_points) || Number.isFinite(tier?.max_skill_points));
  if (!ranked.length) return null;
  const open = ranked.filter((tier) => {
    const skill = tier.skill_points ?? 0;
    const max = tier.max_skill_points ?? 0;
    return max > 0 && skill < max && skill > 0;
  });
  const pool = open.length ? open : ranked;
  return pool.slice().sort(
    (a, b) => (b.max_skill_points ?? 0) - (a.max_skill_points ?? 0) || (b.skill_points ?? 0) - (a.skill_points ?? 0),
  )[0];
}

function recipeEntries(tiers, fallback) {
  const recipes = [];
  const lists = [];
  for (const tier of tiers || []) lists.push(tier?.known_recipes);
  if (Array.isArray(fallback)) lists.push(fallback);
  for (const list of lists) {
    for (const recipe of list || []) {
      const name = text(recipe?.name);
      const id = numberOrNull(recipe?.id);
      if (!name && id == null) continue;
      recipes.push({ id, name });
    }
  }
  const seen = new Set();
  const unique = [];
  for (const recipe of recipes) {
    const key = recipe.name ? recipe.name.toLowerCase() : `id:${recipe.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(recipe);
  }
  unique.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" }));
  return unique;
}

function normalizeOneProfession(entry, bucket) {
  const identity = professionIdentity(entry?.profession?.name, bucket);
  const tiers = Array.isArray(entry?.tiers) ? entry.tiers : [];
  const tier = currentTier(tiers);
  const skill = numberOrNull(tier?.skill_points ?? entry?.skill_points);
  const max = numberOrNull(tier?.max_skill_points ?? entry?.max_skill_points);
  const specialization = specializationLabel(entry?.specialization?.name);
  return {
    id: identity.id,
    name: identity.name,
    kind: identity.kind,
    skill,
    max,
    specialization: specialization || null,
    recipes: recipeEntries(tiers, entry?.known_recipes),
  };
}

export function normalizeProfessions(document) {
  if (!document || typeof document !== "object") return [];
  const rows = [];
  for (const bucket of ["primaries", "secondaries"]) {
    for (const entry of document[bucket] || []) {
      if (!entry?.profession?.name && !entry?.profession?.id) continue;
      rows.push(normalizeOneProfession(entry, bucket));
    }
  }
  const order = new Map(PROFESSION_CATALOG.map((profession, index) => [profession.id, index]));
  rows.sort((a, b) => (order.get(a.id) ?? 1000) - (order.get(b.id) ?? 1000) || a.name.localeCompare(b.name));
  return rows;
}

export function normalizeKeyGear(document) {
  const items = [];
  for (const item of document?.equipped_items || []) {
    const slot = text(item?.slot?.type);
    if (!slot || !SLOT_RANK.has(slot)) continue;
    const enchant = text(item?.enchantments?.[0]?.display_string);
    items.push({
      slot,
      slotName: text(item?.slot?.name),
      itemId: numberOrNull(item?.item?.id),
      name: text(item?.name),
      quality: text(item?.quality?.type),
      qualityName: text(item?.quality?.name),
      itemLevel: numberOrNull(item?.level?.value),
      ...(enchant ? { enchant } : {}),
    });
  }
  items.sort((a, b) => SLOT_RANK.get(a.slot) - SLOT_RANK.get(b.slot));
  return items;
}

function fullName(profile, fallback) {
  return (
    text(profile?.name_search) ||
    [text(profile?.name), text(profile?.surname)].filter(Boolean).join(" ") ||
    fallback ||
    null
  );
}

export function notFoundDetail(rosterLevel) {
  if (Number.isFinite(rosterLevel) && rosterLevel < 10) {
    return `Guild roster lists this character at level ${rosterLevel}. Forever profiles exist from level 10, after a logout. The roster itself can lag a recent level-up by a few hours.`;
  }
  if (Number.isFinite(rosterLevel) && rosterLevel >= 10) {
    return `Guild roster lists level ${rosterLevel}, but the profile returned 404. The character may not have logged out since level 10, or Community Sites and Apps may be turned off in Battle.net privacy settings.`;
  }
  return "The profile returned 404. Forever only publishes characters at level 10 or higher, and only after they log out. A privacy setting can also hide a character.";
}

export function notFoundCharacter(target) {
  const roster = target.roster || null;
  const level = numberOrNull(roster?.level);
  const classId = numberOrNull(roster?.playable_class?.id);
  return {
    status: NOT_FOUND_STATUS,
    slug: target.slug,
    name: target.name || displayNameFromSlug(target.slug),
    level,
    class: classNameFromId(classId),
    classId,
    raceId: numberOrNull(roster?.playable_race?.id),
    faction: factionName(roster?.faction),
    guild: target.guild
      ? {
          name: target.guild.name || null,
          id: numberOrNull(target.guild.id),
          slug: target.guild.slug || null,
          rank: numberOrNull(roster?.rank),
        }
      : null,
    detail: notFoundDetail(level),
  };
}

export function normalizeCharacter({ slug, profile, documents, roster, guild }) {
  const professions = normalizeProfessions(documents?.professions);
  const equipped = numberOrNull(profile?.equipped_item_level);
  const average = numberOrNull(profile?.average_item_level);
  const login = loginFields(profile?.last_login_timestamp);
  const profileGuild = profile?.guild
    ? {
        name: text(profile.guild.name),
        id: numberOrNull(profile.guild.id),
        slug: text(profile.guild.slug),
        rank: numberOrNull(roster?.rank),
      }
    : guild
      ? {
          name: guild.name || null,
          id: numberOrNull(guild.id),
          slug: guild.slug || null,
          rank: numberOrNull(roster?.rank),
        }
      : null;
  return {
    status: "ok",
    slug,
    id: numberOrNull(profile?.id),
    name: fullName(profile, displayNameFromSlug(slug)),
    surname: text(profile?.surname),
    class: text(profile?.character_class?.name),
    race: text(profile?.race?.name),
    level: numberOrNull(profile?.level),
    faction: factionName(profile?.faction),
    guild: profileGuild,
    ruleset: profile?.ruleset
      ? { id: numberOrNull(profile.ruleset.id), name: text(profile.ruleset.name) }
      : null,
    itemLevel: equipped ?? average,
    averageItemLevel: average,
    equippedItemLevel: equipped,
    lastLogin: login.lastLogin,
    lastLoginTimestamp: login.lastLoginTimestamp,
    spec: normalizeSpecializations(documents?.specializations),
    professions,
    keyGear: normalizeKeyGear(documents?.equipment),
  };
}

function pageRecipes(recipes) {
  return (recipes || []).map((recipe) => recipe.name).filter(Boolean);
}

export function toProfessionsFile(characters) {
  const members = [];
  const seenRows = [];
  for (const character of characters) {
    if (character.status !== "ok") continue;
    const crafts = [];
    for (const row of character.professions || []) {
      seenRows.push(row);
      if (!Number.isInteger(row.skill) || row.skill < 1) continue;
      const recipes = pageRecipes(row.recipes);
      const craft = { id: row.id, skill: row.skill, recipes };
      if (row.specialization) craft.specialization = row.specialization;
      const notable = notableTags(recipes);
      if (notable.length) craft.notable = notable;
      crafts.push(craft);
    }
    members.push({
      name: character.name,
      class: character.class || "Unknown",
      crafts,
    });
  }
  members.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  return {
    skillCap: SKILL_CAP,
    professions: catalogWithExtras(seenRows),
    members,
  };
}

export function compareCharacters(a, b) {
  return String(a.name || a.slug || "").localeCompare(String(b.name || b.slug || ""), undefined, {
    sensitivity: "base",
  });
}

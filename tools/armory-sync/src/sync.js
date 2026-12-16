"use strict";

import { CHARACTER_DOCUMENTS } from "./documents.js";
import { BlizzardError } from "./blizzard.js";
import { compareCharacters, normalizeCharacter, notFoundCharacter } from "./normalize.js";
import { characterPath, characterSlug, displayNameFromSlug, guildPath, guildSlug, isSafeSlug } from "./slug.js";

function guildSummary(profile, slug, query) {
  const reported = typeof profile?.slug === "string" ? profile.slug.trim().toLowerCase() : "";
  return {
    name: profile?.name || query,
    id: Number.isFinite(profile?.id) ? profile.id : null,
    slug: isSafeSlug(reported) ? reported : slug,
    faction: profile?.faction?.name || profile?.faction?.type || null,
    ruleset: profile?.ruleset ? { id: profile.ruleset.id ?? null, name: profile.ruleset.name || null } : null,
    memberCount: Number.isFinite(profile?.member_count) ? profile.member_count : null,
    query,
  };
}

function addTarget(targets, next) {
  const existing = targets.get(next.slug);
  if (!existing) {
    targets.set(next.slug, next);
    return;
  }
  if (!existing.roster && next.roster) existing.roster = next.roster;
  if (!existing.guild && next.guild) existing.guild = next.guild;
  if (!existing.name && next.name) existing.name = next.name;
}

function memberTarget(member, guild) {
  const character = member?.character || {};
  let slug = character.slug ? String(character.slug).trim().toLowerCase() : "";
  if (!isSafeSlug(slug)) slug = "";
  if (!slug && character.name && character.surname) {
    try {
      slug = characterSlug(`${character.name} ${character.surname}`);
    } catch {
      slug = "";
    }
  }
  if (!isSafeSlug(slug)) return null;
  const name =
    [character.name, character.surname].filter(Boolean).join(" ") || displayNameFromSlug(slug);
  return {
    slug,
    name,
    roster: {
      level: character.level,
      rank: member.rank,
      faction: character.faction || null,
      playable_class: character.playable_class || null,
      playable_race: character.playable_race || null,
      name: character.name || null,
      surname: character.surname || null,
    },
    guild,
  };
}

async function fetchCharacter(client, target) {
  const profilePath = characterPath(target.slug);
  let profile;
  try {
    profile = await client.get(profilePath, "profile");
  } catch (error) {
    return {
      character: {
        status: "error",
        slug: target.slug,
        name: target.name || displayNameFromSlug(target.slug),
        detail: error.message,
      },
      raw: null,
      missing: [],
      errors: [{ document: "profile", message: error.message }],
    };
  }
  if (!profile.ok) {
    return {
      character: notFoundCharacter(target),
      raw: null,
      missing: [{ document: "profile", status: 404 }],
      errors: [],
    };
  }

  const documents = { profile: profile.json };
  const missing = [];
  const errors = [];
  await Promise.all(
    CHARACTER_DOCUMENTS.map(async (document) => {
      const path = `${profilePath}/${document}`;
      try {
        const result = await client.get(path, "profile");
        if (result.ok) documents[document] = result.json;
        else missing.push({ document, status: result.status });
      } catch (error) {
        errors.push({ document, status: error.status ?? null, message: error.message });
      }
    }),
  );

  const character = normalizeCharacter({
    slug: target.slug,
    profile: profile.json,
    documents,
    roster: target.roster,
    guild: target.guild,
  });
  if (missing.length) character.missingDocuments = missing;
  if (errors.length) character.documentErrors = errors;
  return { character, raw: documents, missing, errors };
}

export async function syncAll({ client, guilds = [], names = [] }) {
  const targets = new Map();
  const guildResults = [];
  const fetchedAt = new Date().toISOString();

  for (const query of guilds) {
    const slug = guildSlug(query);
    const profile = await client.get(guildPath(slug), "profile");
    if (!profile.ok) {
      throw new BlizzardError(
        `Guild "${query}" was not found at ${guildPath(slug)} (${profile.status}). The slug is the guild name in lowercase with spaces as hyphens, on the profile-forever-${client.region} namespace, with no realm. Check the spelling and --region. Guild lookup is not a search.`,
        { status: profile.status, path: guildPath(slug) },
      );
    }
    const roster = await client.get(`${guildPath(slug)}/roster`, "profile");
    if (!roster.ok) {
      throw new BlizzardError(
        `Guild "${query}" exists, but ${guildPath(slug)}/roster returned ${roster.status}.`,
        { status: roster.status, path: `${guildPath(slug)}/roster` },
      );
    }
    const summary = guildSummary(profile.json, slug, query);
    guildResults.push({ summary, profile: profile.json, roster: roster.json });
    const guild = {
      name: summary.name,
      id: summary.id,
      slug: summary.slug,
    };
    const skipped = [];
    for (const member of roster.json?.members || []) {
      const target = memberTarget(member, guild);
      if (!target) {
        skipped.push(member?.character?.name || "(unnamed roster member)");
        continue;
      }
      addTarget(targets, target);
    }
    summary.skippedMembers = skipped;
  }

  for (const name of names) {
    const slug = characterSlug(name);
    if (!isSafeSlug(slug)) {
      throw new BlizzardError(`"${name}" did not become a usable character slug.`);
    }
    addTarget(targets, {
      slug,
      name: /\s/.test(String(name)) ? String(name).trim() : displayNameFromSlug(slug),
      roster: null,
      guild: null,
    });
  }

  if (!targets.size) {
    throw new BlizzardError("No characters to fetch. Pass --guild, --name, or --names.");
  }

  const rows = await Promise.all([...targets.values()].map((target) => fetchCharacter(client, target)));
  rows.sort((a, b) => compareCharacters(a.character, b.character));
  return {
    fetchedAt,
    region: client.region,
    locale: client.locale,
    namespace: client.namespace("profile"),
    guilds: guildResults,
    rows,
  };
}

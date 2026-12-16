"use strict";

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { CHARACTER_DOCUMENTS, documentFileName } from "./documents.js";
import { NOT_FOUND_STATUS, toProfessionsFile } from "./normalize.js";
import { isSafeSlug } from "./slug.js";

function jsonText(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

async function writeJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, jsonText(value), "utf8");
}

export async function writeOutput(outDir, result) {
  const characters = result.rows.map((row) => row.character);
  const professions = toProfessionsFile(characters);
  const counts = {
    requested: characters.length,
    found: characters.filter((character) => character.status === "ok").length,
    notFound: characters.filter((character) => character.status === NOT_FOUND_STATUS).length,
    errors: characters.filter((character) => character.status === "error").length,
    documentErrors: characters.reduce(
      (sum, character) => sum + (character.documentErrors?.length || 0),
      0,
    ),
  };
  const run = {
    tool: "armory-sync",
    region: result.region,
    locale: result.locale,
    namespace: result.namespace,
    fetchedAt: result.fetchedAt,
    guilds: result.guilds.map((guild) => guild.summary),
    counts,
    documents: ["profile", ...CHARACTER_DOCUMENTS],
    note: "Raw Battle.net JSON is under raw/. Normalized files are characters.json and professions.json. professions.json matches the PR #14 sample shape with sample omitted.",
  };

  await writeJson(path.join(outDir, "characters.json"), {
    region: result.region,
    locale: result.locale,
    namespace: result.namespace,
    fetchedAt: result.fetchedAt,
    guilds: result.guilds.map((guild) => guild.summary),
    counts,
    characters,
  });
  await writeJson(path.join(outDir, "professions.json"), professions);
  await writeJson(path.join(outDir, "run.json"), run);

  for (const guild of result.guilds) {
    if (!isSafeSlug(guild.summary.slug)) {
      throw new Error(`Refusing to write guild files for slug "${guild.summary.slug}".`);
    }
    const dir = path.join(outDir, "raw", "guilds", guild.summary.slug);
    await writeJson(path.join(dir, "profile.json"), guild.profile);
    await writeJson(path.join(dir, "roster.json"), guild.roster);
  }

  for (const row of result.rows) {
    if (!row.raw) continue;
    if (!isSafeSlug(row.character.slug)) {
      throw new Error(`Refusing to write character files for slug "${row.character.slug}".`);
    }
    const dir = path.join(outDir, "raw", "characters", row.character.slug);
    const written = {};
    await writeJson(path.join(dir, "profile.json"), row.raw.profile);
    written.profile = "profile.json";
    for (const document of CHARACTER_DOCUMENTS) {
      if (!Object.hasOwn(row.raw, document)) {
        written[document] = null;
        continue;
      }
      const file = documentFileName(document);
      await writeJson(path.join(dir, file), row.raw[document]);
      written[document] = file;
    }
    await writeJson(path.join(dir, "manifest.json"), {
      slug: row.character.slug,
      fetchedAt: result.fetchedAt,
      documents: written,
      missing: row.missing,
      errors: row.errors,
    });
  }

  return { counts, professions };
}

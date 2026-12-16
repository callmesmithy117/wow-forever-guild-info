"use strict";

// Forever has no realms. A character slug is the first name and surname,
// lowercased and joined with a dash. A guild slug is the guild name,
// lowercased, with spaces as hyphens. These rules match the public notes at
// https://mhuijskens.com/WoWForever/Api/ and the shapes checked on 2026-12-01.
// Apostrophes are kept and percent-encoded in the request path. Live slugs for
// punctuated names still need a real API check.

const REGION_LOCALES = Object.freeze({
  us: "en_US",
  eu: "en_GB",
  kr: "ko_KR",
  tw: "zh_TW",
});

export const REGIONS = Object.freeze(Object.keys(REGION_LOCALES));

export function defaultLocale(region) {
  const locale = REGION_LOCALES[region];
  if (!locale) {
    throw new Error(`Unknown region "${region}". Use one of: ${REGIONS.join(", ")}.`);
  }
  return locale;
}

export function assertRegion(region) {
  const normalized = String(region || "").trim().toLowerCase();
  if (!REGION_LOCALES[normalized]) {
    throw new Error(`Unknown region "${region}". Use one of: ${REGIONS.join(", ")}.`);
  }
  return normalized;
}

function slugPiece(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9\p{L}'-]+/gu, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function characterSlug(input) {
  const trimmed = String(input || "").trim().replace(/^\uFEFF/, "");
  if (!trimmed) {
    throw new Error("Character name is empty.");
  }
  if (!/\s/.test(trimmed) && trimmed.includes("-")) {
    const slug = slugPiece(trimmed);
    if (!slug.includes("-") || slug.startsWith("-") || slug.endsWith("-")) {
      throw new Error(`"${trimmed}" is not a first-name and surname slug.`);
    }
    return slug;
  }
  const parts = trimmed.split(/\s+/);
  if (parts.length < 2) {
    throw new Error(
      `"${trimmed}" needs a first name and a surname, for example "Daxan Windfury".`,
    );
  }
  const first = slugPiece(parts[0]);
  const surname = slugPiece(parts.slice(1).join(" "));
  if (!first || !surname) {
    throw new Error(`"${trimmed}" could not be turned into a character slug.`);
  }
  return `${first}-${surname}`;
}

export function guildSlug(input) {
  const trimmed = String(input || "").trim();
  if (!trimmed) {
    throw new Error("Guild name is empty.");
  }
  if (!/\s/.test(trimmed) && trimmed.includes("-")) {
    const slug = slugPiece(trimmed);
    if (!slug) throw new Error(`"${trimmed}" could not be turned into a guild slug.`);
    return slug;
  }
  const slug = slugPiece(trimmed);
  if (!slug) throw new Error(`"${trimmed}" could not be turned into a guild slug.`);
  return slug;
}

export function characterPath(slug) {
  return `/profile/wow/character/${encodeURIComponent(slug)}`;
}

export function guildPath(slug) {
  return `/data/wow/guild/${encodeURIComponent(slug)}`;
}

export function isSafeSlug(slug) {
  return /^[\p{L}0-9][\p{L}0-9'-]*$/u.test(String(slug || ""));
}

export function displayNameFromSlug(slug) {
  return String(slug || "")
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

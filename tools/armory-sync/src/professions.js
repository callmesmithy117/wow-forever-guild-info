"use strict";

// Same catalog and member shape as data/professions.sample.json on
// cursor/professions-prototype-cce6 (PR #14). The prototype page requires
// sample: true and refuses the file otherwise. Real output omits `sample`,
// which is the shape PROFESSIONS.md describes for a later wiring.
// Craft ids, skill, optional specialization, optional notable, and recipes
// are what professions.js normalizeCraft() reads.

export const SKILL_CAP = 300;

export const PROFESSION_CATALOG = Object.freeze([
  { id: "alchemy", name: "Alchemy", kind: "primary" },
  { id: "blacksmithing", name: "Blacksmithing", kind: "primary" },
  { id: "enchanting", name: "Enchanting", kind: "primary" },
  { id: "engineering", name: "Engineering", kind: "primary" },
  { id: "herbalism", name: "Herbalism", kind: "primary" },
  { id: "leatherworking", name: "Leatherworking", kind: "primary" },
  { id: "mining", name: "Mining", kind: "primary" },
  { id: "skinning", name: "Skinning", kind: "primary" },
  { id: "tailoring", name: "Tailoring", kind: "primary" },
  { id: "cooking", name: "Cooking", kind: "secondary" },
  { id: "firstaid", name: "First Aid", kind: "secondary" },
  { id: "fishing", name: "Fishing", kind: "secondary" },
]);

const CATALOG_BY_NAME = new Map(
  PROFESSION_CATALOG.map((profession) => [profession.name.toLowerCase(), profession]),
);

// The professions page filters on these exact specialization strings.
// Forever's profile has been observed to return spell-style names such as
// "Gnomish Engineer". The live string still needs a check against a real
// character; unknown names are passed through.
const SPECIALIZATION_LABELS = new Map([
  ["armorsmith", "Armorsmith"],
  ["weaponsmith", "Weaponsmith"],
  ["master swordsmith", "Weaponsmith (Swords)"],
  ["swordsmith", "Weaponsmith (Swords)"],
  ["swordsmithing", "Weaponsmith (Swords)"],
  ["weaponsmith (swords)", "Weaponsmith (Swords)"],
  ["master axesmith", "Weaponsmith (Axes)"],
  ["axesmith", "Weaponsmith (Axes)"],
  ["axesmithing", "Weaponsmith (Axes)"],
  ["weaponsmith (axes)", "Weaponsmith (Axes)"],
  ["master hammersmith", "Weaponsmith (Hammers)"],
  ["hammersmith", "Weaponsmith (Hammers)"],
  ["hammersmithing", "Weaponsmith (Hammers)"],
  ["weaponsmith (hammers)", "Weaponsmith (Hammers)"],
  ["gnomish engineer", "Gnomish Engineering"],
  ["gnomish engineering", "Gnomish Engineering"],
  ["goblin engineer", "Goblin Engineering"],
  ["goblin engineering", "Goblin Engineering"],
  ["dragonscale leatherworking", "Dragonscale Leatherworking"],
  ["elemental leatherworking", "Elemental Leatherworking"],
  ["tribal leatherworking", "Tribal Leatherworking"],
]);

export function professionIdentity(name, bucket) {
  const label = String(name || "").trim();
  const known = CATALOG_BY_NAME.get(label.toLowerCase());
  if (known) return { id: known.id, name: known.name, kind: known.kind };
  const id = label.toLowerCase().replace(/[^a-z0-9]+/g, "") || "unknown";
  return {
    id,
    name: label || "Unknown",
    kind: bucket === "secondaries" ? "secondary" : "primary",
  };
}

export function specializationLabel(name) {
  const label = String(name || "").trim();
  if (!label) return "";
  return SPECIALIZATION_LABELS.get(label.toLowerCase()) || label;
}

export function notableTags(recipes) {
  const tags = [];
  const names = Array.isArray(recipes) ? recipes : [];
  if (names.some((recipe) => /transmute/i.test(String(recipe)))) tags.push("Transmute");
  if (names.some((recipe) => /\bflask\b/i.test(String(recipe)))) tags.push("Flask");
  return tags;
}

export function catalogWithExtras(rows) {
  const extras = [];
  const seen = new Set(PROFESSION_CATALOG.map((profession) => profession.id));
  for (const row of rows) {
    if (!row?.id || seen.has(row.id)) continue;
    seen.add(row.id);
    extras.push({
      id: row.id,
      name: row.name || row.id,
      kind: row.kind === "secondary" ? "secondary" : "primary",
    });
  }
  return PROFESSION_CATALOG.map((profession) => ({ ...profession })).concat(extras);
}

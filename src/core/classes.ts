export const OTHER_SPEC = "Other / Custom";

export interface ClassInfo {
  name: string;
  color: string;
  roles: readonly string[];
  specs: readonly string[];
}

export const CLASSES: readonly ClassInfo[] = [
  { name: "Warrior", color: "#C69B6D", roles: ["Tank", "Melee DPS"], specs: ["Protection", "Fury", "Fury/Prot", "Arms"] },
  { name: "Paladin", color: "#F48CBA", roles: ["Tank", "Healer", "Melee DPS"], specs: ["Holy", "Protection", "Retribution"] },
  { name: "Hunter", color: "#AAD372", roles: ["Ranged DPS"], specs: ["Marksmanship", "Beast Mastery", "Survival"] },
  { name: "Rogue", color: "#FFF468", roles: ["Melee DPS"], specs: ["Combat", "Assassination", "Subtlety"] },
  { name: "Priest", color: "#FFFFFF", roles: ["Healer", "Ranged DPS"], specs: ["Holy", "Discipline", "Shadow"] },
  { name: "Shaman", color: "#0070DD", roles: ["Healer", "Melee DPS", "Ranged DPS"], specs: ["Restoration", "Elemental", "Enhancement"] },
  { name: "Mage", color: "#3FC7EB", roles: ["Ranged DPS"], specs: ["Frost", "Fire", "Arcane"] },
  { name: "Warlock", color: "#8788EE", roles: ["Ranged DPS"], specs: ["Destro / SM-Ruin", "Affliction", "Demonology"] },
  { name: "Druid", color: "#FF7C0A", roles: ["Tank", "Healer", "Melee DPS", "Ranged DPS"], specs: ["Feral Tank", "Feral DPS (Cat)", "Restoration", "Balance"] },
];

export const ROLES = ["Tank", "Healer", "Melee DPS", "Ranged DPS"] as const;

export interface TimeZoneInfo {
  code: string;
  label: string;
  iana: string;
}

export const TIME_ZONES: readonly TimeZoneInfo[] = [
  { code: "PT", label: "Pacific (PT)", iana: "America/Los_Angeles" },
  { code: "MT", label: "Mountain (MT)", iana: "America/Denver" },
  { code: "CT", label: "Central (CT)", iana: "America/Chicago" },
  { code: "ET", label: "Eastern (ET)", iana: "America/New_York" },
  { code: "AKT", label: "Alaska (AKT)", iana: "America/Anchorage" },
  { code: "HT", label: "Hawaii (HT)", iana: "Pacific/Honolulu" },
];

/** 0 = Monday … 6 = Sunday. Matches the signup column order. */
export const DAYS = [
  { day_of_week: 0, key: "Mon", name: "Monday" },
  { day_of_week: 1, key: "Tue", name: "Tuesday" },
  { day_of_week: 2, key: "Wed", name: "Wednesday" },
  { day_of_week: 3, key: "Thu", name: "Thursday" },
  { day_of_week: 4, key: "Fri", name: "Friday" },
  { day_of_week: 5, key: "Sat", name: "Saturday" },
  { day_of_week: 6, key: "Sun", name: "Sunday" },
] as const;

export function classByName(name: string): ClassInfo | undefined {
  return CLASSES.find((entry) => entry.name === name);
}

export function timeZoneByCode(code: string): TimeZoneInfo | undefined {
  return TIME_ZONES.find((zone) => zone.code === code);
}

export function canonicalClass(value: string): string | null {
  const key = value.trim().toLowerCase();
  return CLASSES.find((entry) => entry.name.toLowerCase() === key)?.name ?? null;
}

export function canonicalRole(value: string): string | null {
  const key = value.trim().toLowerCase().replace(/\s+/g, " ");
  const map: Record<string, string> = {
    tank: "Tank",
    healer: "Healer",
    heal: "Healer",
    "melee dps": "Melee DPS",
    melee: "Melee DPS",
    mdps: "Melee DPS",
    "ranged dps": "Ranged DPS",
    ranged: "Ranged DPS",
    rdps: "Ranged DPS",
  };
  return map[key] ?? null;
}

const SPEC_ALIASES: Record<string, string> = {
  prot: "Protection",
  ret: "Retribution",
  bm: "Beast Mastery",
  beastmaster: "Beast Mastery",
  "beast master": "Beast Mastery",
  mm: "Marksmanship",
  marks: "Marksmanship",
  disc: "Discipline",
  resto: "Restoration",
  enh: "Enhancement",
  destro: "Destro / SM-Ruin",
  destruction: "Destro / SM-Ruin",
  "sm/ruin": "Destro / SM-Ruin",
  "sm-ruin": "Destro / SM-Ruin",
  demo: "Demonology",
  feral: "Feral DPS (Cat)",
  "feral cat": "Feral DPS (Cat)",
  "feral dps": "Feral DPS (Cat)",
  cat: "Feral DPS (Cat)",
  boomkin: "Balance",
  boomie: "Balance",
};

export function canonicalSpec(className: string, value: string): { spec: string; customText: string | null } | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const info = classByName(className);
  if (!info) return null;
  if (trimmed.toLowerCase() === OTHER_SPEC.toLowerCase()) return { spec: OTHER_SPEC, customText: null };
  const exact = info.specs.find((spec) => spec.toLowerCase() === trimmed.toLowerCase());
  if (exact) return { spec: exact, customText: null };
  const alias = SPEC_ALIASES[trimmed.toLowerCase()];
  if (alias && info.specs.includes(alias)) return { spec: alias, customText: null };
  return { spec: OTHER_SPEC, customText: trimmed };
}

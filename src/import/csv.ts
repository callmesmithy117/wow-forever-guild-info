import { DAYS, canonicalClass, canonicalRole, canonicalSpec, classByName, timeZoneByCode } from "../core/classes.js";
import { parseRaidWindow } from "../core/schedule.js";
import { canonicalZoneCode } from "../core/time.js";
import { validateRaider, type AvailabilityInput, type RaiderInput } from "../core/validate.js";
import type { RosterRepository } from "../db/types.js";

export interface ImportError {
  line: number;
  message: string;
}

export interface ParsedImport {
  line: number;
  discordId: string;
  username: string;
  raider: RaiderInput;
}

export interface ParseResult {
  rows: ParsedImport[];
  errors: ImportError[];
}

const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export function parseRosterCsv(text: string, now = new Date()): ParseResult {
  const table = parseCsv(text);
  const headerIndex = table.findIndex((row) => row.some((cell) => headerKey(cell) === "name"));
  if (headerIndex < 0) return { rows: [], errors: [{ line: 1, message: "No Character Name header found." }] };
  const header = table[headerIndex] ?? [];
  const columns = new Map<string, number>();
  header.forEach((cell, index) => {
    const key = headerKey(cell);
    if (key && !columns.has(key)) columns.set(key, index);
  });
  if (!columns.has("name")) return { rows: [], errors: [{ line: headerIndex + 1, message: "No Character Name header found." }] };

  const rows: ParsedImport[] = [];
  const errors: ImportError[] = [];
  for (let index = headerIndex + 1; index < table.length; index += 1) {
    const row = table[index] ?? [];
    if (row.every((cell) => cell.trim() === "")) continue;
    const line = index + 1;
    try {
      const parsed = parseRow(row, columns, line, now);
      if (parsed) rows.push(parsed);
    } catch (error) {
      errors.push({ line, message: error instanceof Error ? error.message : "Could not parse row." });
    }
  }
  return { rows, errors };
}

export async function importRosterCsv(repo: RosterRepository, text: string, now = new Date()): Promise<{
  imported: number;
  updated: number;
  errors: ImportError[];
}> {
  const parsed = parseRosterCsv(text, now);
  let imported = 0;
  let updated = 0;
  for (const row of parsed.rows) {
    try {
      await repo.upsertUser({
        discord_id: row.discordId,
        username: row.username,
        global_name: null,
        avatar: null,
        is_officer: null,
      }, now);
      const existing = await repo.findRaiderByName(row.raider.character_name);
      if (!existing) {
        await repo.createRaider(row.discordId, row.raider, now);
        imported += 1;
      } else if (existing.owner_discord_id !== row.discordId) {
        parsed.errors.push({ line: row.line, message: `${row.raider.character_name} already belongs to another player.` });
      } else {
        await repo.updateRaider(existing.id, row.raider, now);
        updated += 1;
      }
    } catch (error) {
      parsed.errors.push({ line: row.line, message: error instanceof Error ? error.message : "Import failed." });
    }
  }
  return { imported, updated, errors: parsed.errors };
}

function parseRow(row: string[], columns: Map<string, number>, line: number, now: Date): ParsedImport | null {
  const cell = (key: string) => {
    const index = columns.get(key);
    if (index == null) return "";
    return (row[index] ?? "").trim();
  };
  const name = cell("name").replace(/\s+/g, " ");
  if (!name || headerKey(name) === "name") return null;
  const className = canonicalClass(cell("className"));
  if (!className) throw new Error(`${name}: unknown class "${cell("className")}".`);
  const role = canonicalRole(cell("role"));
  if (!role) throw new Error(`${name}: unknown role "${cell("role")}".`);
  const info = classByName(className);
  if (!info?.roles.includes(role)) throw new Error(`${name}: ${className} cannot play ${role}.`);

  const preferredRaw = cell("spec");
  const preferred = canonicalSpec(className, preferredRaw);
  if (!preferred) throw new Error(`${name}: preferred spec is required.`);
  const offRaw = cell("offSpec");
  const off = offRaw ? canonicalSpec(className, offRaw) : null;
  const specParts: string[] = [];
  if (preferred.customText) specParts.push(preferred.customText);
  if (off?.customText) specParts.push(`Off spec: ${off.customText}`);
  const extraNotes = cell("specNotes");
  if (extraNotes) specParts.push(extraNotes);
  let specNotes = specParts.join("\n") || null;
  let offSpec = off && off.spec !== preferred.spec ? off.spec : null;
  if (preferred.spec === "Other / Custom" && !specNotes) specNotes = preferredRaw || "Custom spec";
  if (offSpec === "Other / Custom" && !specNotes) specNotes = offRaw;

  const level = Number.parseInt(cell("level"), 10);
  if (!Number.isInteger(level)) throw new Error(`${name}: level is required.`);
  const zoneCode = canonicalZoneCode(cell("zone"));
  if (!zoneCode) throw new Error(`${name}: unknown time zone "${cell("zone")}".`);
  const zone = timeZoneByCode(zoneCode);
  if (!zone) throw new Error(`${name}: unknown time zone.`);

  const weeknight = resolveWindow(cell("weeknightStart"), cell("weeknightEnd"), zone.iana, now);
  const weekendRawStart = cell("weekendStart");
  const weekendRawEnd = cell("weekendEnd");
  const weekendSame = /same as weeknights/i.test(weekendRawStart) || /same as weeknights/i.test(weekendRawEnd);
  const weekend = weekendSame || (!weekendRawStart && !weekendRawEnd)
    ? weeknight
    : resolveWindow(weekendRawStart, weekendRawEnd, zone.iana, now);

  const availability: AvailabilityInput[] = DAYS.map((day, index) => {
    const key = DAY_KEYS[index] ?? "mon";
    const status = canonicalStatus(cell(key));
    const perDay = resolveWindow(cell(`${key}Start`), cell(`${key}End`), zone.iana, now);
    const window = perDay ?? (index >= 5 ? weekend : weeknight);
    if (status === "No") return { day_of_week: day.day_of_week, status, start_min: null, end_min: null };
    if (!window) throw new Error(`${name}: ${day.name} is ${status} but no raid-window times could be derived.`);
    return { day_of_week: day.day_of_week, status, start_min: window.start_min, end_min: window.end_min };
  });

  const discordName = cell("discordName");
  const explicitId = cell("discordId");
  const discordId = explicitId || `import:${slug(discordName || name)}`;
  const username = discordName || explicitId || discordId;
  const draft: RaiderInput = {
    character_name: name,
    class_name: className,
    primary_role: role,
    preferred_spec: preferred.spec,
    off_spec: offSpec,
    spec_notes: specNotes,
    level,
    time_zone: zoneCode,
    notes: cell("notes") || null,
    availability,
  };
  const raider = validateRaider(draft);
  return { line, discordId, username, raider };
}

function resolveWindow(startRaw: string, endRaw: string, timeZone: string, now: Date): { start_min: number; end_min: number } | null {
  if (!startRaw.trim() || !endRaw.trim()) return null;
  if (/same as weeknights/i.test(startRaw) || /same as weeknights/i.test(endRaw)) return null;
  return parseRaidWindow(startRaw, endRaw, timeZone, now);
}

function canonicalStatus(value: string): "Yes" | "Maybe" | "No" {
  const key = value.trim().toLowerCase();
  if (key === "yes" || key === "y") return "Yes";
  if (key === "maybe" || key === "m") return "Maybe";
  return "No";
}

function slug(value: string): string {
  const cleaned = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return (cleaned || "unknown").slice(0, 64);
}

function headerKey(value: string): string | null {
  const normalized = normalizeHeaderCell(value);
  if (normalized === "character name" || normalized.endsWith(" character name")) return "name";
  if (normalized === "discord name" || normalized.endsWith(" discord name")) return "discordName";
  if (normalized === "discord id" || normalized.endsWith(" discord id")) return "discordId";
  const exact: Record<string, string> = {
    class: "className",
    "primary role": "role",
    "preferred spec": "spec",
    "current off spec": "offSpec",
    "off spec": "offSpec",
    "spec notes": "specNotes",
    "current level": "level",
    level: "level",
    "time zone": "zone",
    timezone: "zone",
    mon: "mon",
    monday: "mon",
    tue: "tue",
    tuesday: "tue",
    wed: "wed",
    wednesday: "wed",
    thu: "thu",
    thursday: "thu",
    fri: "fri",
    friday: "fri",
    sat: "sat",
    saturday: "sat",
    sun: "sun",
    sunday: "sun",
    "weeknight start": "weeknightStart",
    "weeknight end": "weeknightEnd",
    "weekend start": "weekendStart",
    "weekend end": "weekendEnd",
    notes: "notes",
  };
  for (const day of DAY_KEYS) {
    exact[`${day} start`] = `${day}Start`;
    exact[`${day} end`] = `${day}End`;
  }
  return exact[normalized] ?? null;
}

function normalizeHeaderCell(value: string): string {
  return value
    .replace(/^\uFEFF/, "")
    .replace(/\u00a0/g, " ")
    .trim()
    .replace(/^[^A-Za-z0-9]+/, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch ?? "";
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch ?? "";
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

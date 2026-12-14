import { CLASSES, DAYS, OTHER_SPEC, classByName, timeZoneByCode } from "./classes.js";
import { ValidationError } from "./errors.js";
import { availabilityError, type AvailStatus } from "./schedule.js";

export interface AvailabilityInput {
  day_of_week: number;
  status: AvailStatus;
  start_min: number | null;
  end_min: number | null;
}

export interface RaiderInput {
  character_name: string;
  class_name: string;
  primary_role: string;
  preferred_spec: string;
  off_spec: string | null;
  spec_notes: string | null;
  level: number;
  time_zone: string;
  notes: string | null;
  availability: AvailabilityInput[];
}

const NAME_PATTERN = /^[\p{L}][\p{L}' .-]{1,31}$/u;

function asRecord(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ValidationError({ body: "Expected an object." });
  }
  return input as Record<string, unknown>;
}

function nullableMinute(value: unknown): number | null | undefined {
  if (value == null || value === "") return null;
  if (typeof value === "number") return value;
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) return Number(value.trim());
  return undefined;
}

export function validateRaider(input: unknown): RaiderInput {
  const body = asRecord(input);
  const fields: Record<string, string> = {};

  const characterName = typeof body.character_name === "string" ? body.character_name.trim().replace(/\s+/g, " ") : "";
  if (!NAME_PATTERN.test(characterName)) {
    fields.character_name = "Character name must be 2–32 letters and may include spaces, hyphens, or apostrophes.";
  }

  const className = typeof body.class_name === "string" ? body.class_name.trim() : "";
  const classInfo = classByName(className);
  if (!classInfo) fields.class_name = "Choose a class.";

  const primaryRole = typeof body.primary_role === "string" ? body.primary_role.trim() : "";
  if (classInfo && !classInfo.roles.includes(primaryRole)) {
    fields.primary_role = "Choose a role this class can play.";
  } else if (!classInfo && !primaryRole) {
    fields.primary_role = "Choose a primary role.";
  }

  const preferredSpec = typeof body.preferred_spec === "string" ? body.preferred_spec.trim() : "";
  const specNotesRaw = typeof body.spec_notes === "string" ? body.spec_notes.trim() : "";
  let offSpec: string | null = null;
  if (typeof body.off_spec === "string" && body.off_spec.trim()) {
    offSpec = body.off_spec.trim();
  }

  if (classInfo) {
    if (preferredSpec !== OTHER_SPEC && !classInfo.specs.includes(preferredSpec)) {
      fields.preferred_spec = "Choose a spec for that class.";
    }
    if (offSpec && offSpec !== OTHER_SPEC && !classInfo.specs.includes(offSpec)) {
      fields.off_spec = "Choose an off spec for that class, or leave it blank.";
    } else if (offSpec && offSpec === preferredSpec && preferredSpec !== OTHER_SPEC) {
      fields.off_spec = "Off spec must be different from the preferred spec.";
    }
  }

  const custom = preferredSpec === OTHER_SPEC || offSpec === OTHER_SPEC;
  if (custom && !specNotesRaw) fields.spec_notes = "Spec notes are required when a spec is Other / Custom.";
  if (specNotesRaw.length > 280) fields.spec_notes = "Spec notes must be 280 characters or fewer.";

  const levelValue = typeof body.level === "number" ? body.level : Number(body.level);
  if (!Number.isInteger(levelValue) || levelValue < 1 || levelValue > 60) {
    fields.level = "Level must be a whole number from 1 to 60.";
  }

  const timeZone = typeof body.time_zone === "string" ? body.time_zone.trim() : "";
  if (!timeZoneByCode(timeZone)) fields.time_zone = "Choose a time zone.";

  let notes: string | null = null;
  if (typeof body.notes === "string" && body.notes.trim()) {
    notes = body.notes.trim();
    if (notes.length > 1000) fields.notes = "Notes must be 1000 characters or fewer.";
  }

  const availability = parseAvailability(body.availability, fields);
  if (Object.keys(fields).length) throw new ValidationError(fields);

  return {
    character_name: characterName,
    class_name: className,
    primary_role: primaryRole,
    preferred_spec: preferredSpec,
    off_spec: offSpec,
    spec_notes: specNotesRaw || null,
    level: levelValue,
    time_zone: timeZone,
    notes,
    availability,
  };
}

function parseAvailability(value: unknown, fields: Record<string, string>): AvailabilityInput[] {
  if (!Array.isArray(value)) {
    fields.availability = "Availability for all seven days is required.";
    return [];
  }
  const days: AvailabilityInput[] = [];
  const seen = new Set<number>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object") {
      fields.availability = "Availability entries must be objects.";
      continue;
    }
    const row = entry as Record<string, unknown>;
    const day = typeof row.day_of_week === "number" ? row.day_of_week : Number(row.day_of_week);
    const status = typeof row.status === "string" ? row.status.trim() : "";
    const start = nullableMinute(row.start_min);
    const end = nullableMinute(row.end_min);
    if (!Number.isInteger(day) || day < 0 || day > 6) {
      fields.availability = "day_of_week must be an integer from 0 (Monday) through 6 (Sunday).";
      continue;
    }
    if (seen.has(day)) {
      fields.availability = "Each day can only be listed once.";
      continue;
    }
    seen.add(day);
    if (start === undefined || end === undefined) {
      fields[`availability.${day}`] = "Start and end must be whole numbers of minutes, or null.";
      continue;
    }
    const message = availabilityError(status, start, end);
    if (message) {
      fields[`availability.${day}`] = message;
      continue;
    }
    days.push({
      day_of_week: day,
      status: status as AvailStatus,
      start_min: status === "No" ? null : start,
      end_min: status === "No" ? null : end,
    });
  }
  if (seen.size !== DAYS.length && !fields.availability) {
    fields.availability = "Choose Yes, Maybe, or No for every day, Monday through Sunday.";
  }
  days.sort((a, b) => a.day_of_week - b.day_of_week);
  return days;
}

export function validateBannerTitle(value: unknown): string {
  if (typeof value !== "string") throw new ValidationError({ banner_title: "Banner title is required." });
  const title = value.trim();
  if (!title) throw new ValidationError({ banner_title: "Banner title is required." });
  if (title.length > 80) throw new ValidationError({ banner_title: "Banner title must be 80 characters or fewer." });
  if (/[\u0000-\u001F]/.test(title)) throw new ValidationError({ banner_title: "Banner title cannot include line breaks." });
  return title;
}

export function metaPayload(bannerTitle: string): {
  classes: readonly { name: string; color: string; roles: readonly string[]; specs: readonly string[] }[];
  other_spec: string;
  time_zones: readonly { code: string; label: string }[];
  days: typeof DAYS;
  statuses: AvailStatus[];
  banner_title: string;
  level: { min: number; max: number };
  raid_window: { time_zone: string; start_min: number; end_min: number; step: number };
} {
  return {
    classes: CLASSES.map((entry) => ({
      name: entry.name,
      color: entry.color,
      roles: entry.roles,
      specs: entry.specs,
    })),
    other_spec: OTHER_SPEC,
    time_zones: [
      { code: "PT", label: "Pacific (PT)" },
      { code: "MT", label: "Mountain (MT)" },
      { code: "CT", label: "Central (CT)" },
      { code: "ET", label: "Eastern (ET)" },
      { code: "AKT", label: "Alaska (AKT)" },
      { code: "HT", label: "Hawaii (HT)" },
    ],
    days: DAYS,
    statuses: ["Yes", "Maybe", "No"],
    banner_title: bannerTitle,
    level: { min: 1, max: 60 },
    raid_window: { time_zone: "America/Denver", start_min: 18 * 60, end_min: 23 * 60, step: 30 },
  };
}

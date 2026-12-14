export interface CivilTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export interface Clock {
  h: number;
  min: number;
}

export function tzParts(date: Date, timeZone: string): CivilTime {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  let year = Number(parts.year);
  let month = Number(parts.month);
  let day = Number(parts.day);
  let hour = Number(parts.hour);
  if (hour === 24) {
    hour = 0;
    const rolled = addDays(year, month, day, 1);
    year = rolled.year;
    month = rolled.month;
    day = rolled.day;
  }
  return {
    year,
    month,
    day,
    hour,
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

export function addDays(year: number, month: number, day: number, delta: number): { year: number; month: number; day: number } {
  const date = new Date(Date.UTC(year, month - 1, day + delta));
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

export function ymd(parts: { year: number; month: number; day: number }): string {
  const month = String(parts.month).padStart(2, "0");
  const day = String(parts.day).padStart(2, "0");
  return `${parts.year.toString().padStart(4, "0")}-${month}-${day}`;
}

export function compareYmd(a: { year: number; month: number; day: number }, b: { year: number; month: number; day: number }): number {
  const left = ymd(a);
  const right = ymd(b);
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

/** Convert a wall-clock time in `timeZone` to a UTC epoch millisecond. */
export function zonedToUtc(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): number {
  let utc = Date.UTC(year, month - 1, day, hour, minute, 0);
  for (let i = 0; i < 4; i += 1) {
    const parts = tzParts(new Date(utc), timeZone);
    const actual = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    const desired = Date.UTC(year, month - 1, day, hour, minute, 0);
    const diff = actual - desired;
    if (diff === 0) return utc;
    utc -= diff;
  }
  return utc;
}

export function formatClock(hour: number, minute: number): string {
  const meridiem = hour >= 12 ? "PM" : "AM";
  const shown = hour % 12 || 12;
  return `${shown}:${String(minute).padStart(2, "0")} ${meridiem}`;
}

export function parseClock(value: string): Clock | null {
  const raw = value.trim();
  if (!raw || raw === "—" || raw === "-" || raw.toLowerCase() === "n/a") return null;
  const match = raw.match(/^(\d{1,2})(?::(\d{2}))?\s*([AaPp]\.?[Mm]\.?)?$/);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = match[2] === undefined ? 0 : Number(match[2]);
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || minute > 59) return null;
  const meridiem = match[3] ? match[3].replace(/\./g, "").toUpperCase() : null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    if (meridiem === "AM") hour = hour === 12 ? 0 : hour;
    else hour = hour === 12 ? 12 : hour + 12;
  } else if (hour === 24 && minute === 0) {
    hour = 0;
  } else if (hour > 23) {
    return null;
  }
  return { h: hour, min: minute };
}

/** Sheet labels such as "Eastern (ET)" or "PT" become a zone code. */
export function canonicalZoneCode(label: string): string | null {
  const text = label.toUpperCase();
  const code = text.match(/\b(AKT|HT|PT|MT|CT|ET)\b/);
  if (code?.[1]) return code[1];
  if (text.includes("HAWAII")) return "HT";
  if (text.includes("ALASKA")) return "AKT";
  if (text.includes("PACIFIC")) return "PT";
  if (text.includes("CENTRAL")) return "CT";
  if (text.includes("EASTERN")) return "ET";
  if (text.includes("MOUNTAIN")) return "MT";
  return null;
}

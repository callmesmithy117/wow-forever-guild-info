import { timeZoneByCode } from "./classes.js";
import { compareYmd, formatClock, parseClock, tzParts, zonedToUtc, type Clock } from "./time.js";

/** Raid nights are defined in Mountain Time and labeled in the player's zone. */
export const RAID_TZ = "America/Denver";
export const RAID_START_MIN = 18 * 60;
export const RAID_END_MIN = 23 * 60;
export const SLOT_MINUTES = 30;

export type AvailStatus = "Yes" | "Maybe" | "No";

export interface RaidSlot {
  start_min: number;
  label: string;
}

export function raidSlotMinutes(): number[] {
  const slots: number[] = [];
  for (let minute = RAID_START_MIN; minute <= RAID_END_MIN; minute += SLOT_MINUTES) slots.push(minute);
  return slots;
}

export function isRaidSlot(value: number): boolean {
  return Number.isInteger(value)
    && value >= RAID_START_MIN
    && value <= RAID_END_MIN
    && (value - RAID_START_MIN) % SLOT_MINUTES === 0;
}

export function availabilityError(status: string, start: number | null, end: number | null): string | null {
  if (status !== "Yes" && status !== "Maybe" && status !== "No") return "Status must be Yes, Maybe, or No.";
  if (status === "No") {
    if (start != null || end != null) return "No days cannot include a start or end.";
    return null;
  }
  if (start == null || end == null) return "Yes and Maybe need a start and end inside the raid window.";
  if (!isRaidSlot(start) || !isRaidSlot(end)) {
    return "Start and end must be 30-minute marks from 6:00 PM to 11:00 PM Mountain Time.";
  }
  if (end <= start) return "End must be later than start.";
  return null;
}

export function raidSlotsForZone(timeZone: string, now: Date): RaidSlot[] {
  const denver = tzParts(now, RAID_TZ);
  return raidSlotMinutes().map((minute) => {
    const utc = zonedToUtc(denver.year, denver.month, denver.day, Math.floor(minute / 60), minute % 60, RAID_TZ);
    const local = tzParts(new Date(utc), timeZone);
    const shift = compareYmd(local, denver);
    const suffix = shift > 0 ? " (+1)" : shift < 0 ? " (-1)" : "";
    return { start_min: minute, label: `${formatClock(local.hour, local.minute)}${suffix}` };
  });
}

export function raidSlotsForCode(code: string, now: Date): RaidSlot[] | null {
  const zone = timeZoneByCode(code);
  if (!zone) return null;
  return raidSlotsForZone(zone.iana, now);
}

/**
 * Interpret a player-local clock pair on Mountain Time's calendar date,
 * then keep the overlap with 18:00–23:00 MT snapped onto the 30-minute grid.
 * Returns null when the window misses the raid window.
 */
export function clocksToRaidWindow(start: Clock, end: Clock, timeZone: string, now: Date): { start_min: number; end_min: number } | null {
  const denver = tzParts(now, RAID_TZ);
  const startUtc = zonedToUtc(denver.year, denver.month, denver.day, start.h, start.min, timeZone);
  const startMins = start.h * 60 + start.min;
  const endMins = end.h * 60 + end.min;
  const endDate = endMins <= startMins
    ? { year: denver.year, month: denver.month, day: denver.day, plus: 1 }
    : { year: denver.year, month: denver.month, day: denver.day, plus: 0 };
  const endDay = endDate.plus
    ? shiftDate(denver.year, denver.month, denver.day, 1)
    : denver;
  let endUtc = zonedToUtc(endDay.year, endDay.month, endDay.day, end.h, end.min, timeZone);
  if (endUtc <= startUtc) endUtc += 24 * 60 * 60 * 1000;

  const startLocal = tzParts(new Date(startUtc), RAID_TZ);
  const endLocal = tzParts(new Date(endUtc), RAID_TZ);
  let startMt = startLocal.hour * 60 + startLocal.minute + compareYmd(startLocal, denver) * 1440;
  let endMt = endLocal.hour * 60 + endLocal.minute + compareYmd(endLocal, denver) * 1440;
  if (endMt <= startMt) endMt += 1440;
  return snapToRaidWindow(startMt, endMt);
}

export function snapToRaidWindow(startMt: number, endMt: number): { start_min: number; end_min: number } | null {
  if (endMt <= startMt) return null;
  const overlappedStart = Math.max(startMt, RAID_START_MIN);
  const overlappedEnd = Math.min(endMt, RAID_END_MIN);
  if (overlappedEnd - overlappedStart < SLOT_MINUTES) return null;
  const start = Math.ceil(overlappedStart / SLOT_MINUTES) * SLOT_MINUTES;
  const end = Math.floor(overlappedEnd / SLOT_MINUTES) * SLOT_MINUTES;
  if (!isRaidSlot(start) || !isRaidSlot(end) || end - start < SLOT_MINUTES) return null;
  return { start_min: start, end_min: end };
}

export function parseRaidWindow(startRaw: string, endRaw: string, timeZone: string, now: Date): { start_min: number; end_min: number } | null {
  const startText = startRaw.trim();
  const endText = endRaw.trim();
  if (/^\d+$/.test(startText) && /^\d+$/.test(endText)) {
    const start = Number(startText);
    const end = Number(endText);
    if (isRaidSlot(start) && isRaidSlot(end) && end > start) return { start_min: start, end_min: end };
    return null;
  }
  const start = parseClock(startText);
  const end = parseClock(endText);
  if (!start || !end) return null;
  return clocksToRaidWindow(start, end, timeZone, now);
}

function shiftDate(year: number, month: number, day: number, delta: number): { year: number; month: number; day: number } {
  const date = new Date(Date.UTC(year, month - 1, day + delta));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

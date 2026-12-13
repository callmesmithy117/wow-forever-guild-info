import assert from "node:assert/strict";
import { test } from "node:test";
import {
  availabilityError,
  clocksToRaidWindow,
  raidSlotsForZone,
} from "../src/core/schedule.js";
import { parseClock } from "../src/core/time.js";

const WINTER = new Date("2026-01-15T18:00:00.000Z");
const SUMMER = new Date("2026-07-15T18:00:00.000Z");

test("winter slot labels shift the 6:00–11:00 PM Mountain window into each zone", () => {
  const mt = raidSlotsForZone("America/Denver", WINTER);
  assert.equal(mt[0]?.label, "6:00 PM");
  assert.equal(mt.at(-1)?.label, "11:00 PM");
  assert.equal(mt[0]?.start_min, 18 * 60);
  assert.equal(mt.at(-1)?.start_min, 23 * 60);
  assert.equal(mt.length, 11);

  const pt = raidSlotsForZone("America/Los_Angeles", WINTER);
  assert.equal(pt[0]?.label, "5:00 PM");
  assert.equal(pt.at(-1)?.label, "10:00 PM");

  const ct = raidSlotsForZone("America/Chicago", WINTER);
  assert.equal(ct[0]?.label, "7:00 PM");
  assert.equal(ct.at(-1)?.label, "12:00 AM (+1)");

  const et = raidSlotsForZone("America/New_York", WINTER);
  assert.equal(et[0]?.label, "8:00 PM");
  assert.equal(et.at(-1)?.label, "1:00 AM (+1)");

  const akt = raidSlotsForZone("America/Anchorage", WINTER);
  assert.equal(akt[0]?.label, "4:00 PM");
  assert.equal(akt.at(-1)?.label, "9:00 PM");

  const ht = raidSlotsForZone("Pacific/Honolulu", WINTER);
  assert.equal(ht[0]?.label, "3:00 PM");
  assert.equal(ht.at(-1)?.label, "8:00 PM");
});

test("summer Hawaii is four hours behind Mountain Daylight Time", () => {
  const ht = raidSlotsForZone("Pacific/Honolulu", SUMMER);
  assert.equal(ht[0]?.label, "2:00 PM");
  assert.equal(ht.at(-1)?.label, "7:00 PM");
  const pt = raidSlotsForZone("America/Los_Angeles", SUMMER);
  assert.equal(pt[0]?.label, "5:00 PM");
});

test("legacy player-local clocks snap onto the Mountain raid window", () => {
  const start = parseClock("6:00 PM");
  const end = parseClock("10:00 PM");
  assert.ok(start && end);
  const window = clocksToRaidWindow(start, end, "America/Los_Angeles", WINTER);
  assert.deepEqual(window, { start_min: 19 * 60, end_min: 23 * 60 });
});

test("a morning window that misses raid time is dropped", () => {
  const start = parseClock("10:00 AM");
  const end = parseClock("2:00 PM");
  assert.ok(start && end);
  assert.equal(clocksToRaidWindow(start, end, "America/Denver", WINTER), null);
});

test("availability rules reject off-grid and backwards windows", () => {
  assert.equal(availabilityError("No", null, null), null);
  assert.match(availabilityError("No", 1080, 1380) ?? "", /cannot include/);
  assert.match(availabilityError("Yes", null, null) ?? "", /need a start/);
  assert.match(availabilityError("Yes", 1081, 1380) ?? "", /30-minute/);
  assert.match(availabilityError("Maybe", 1380, 1080) ?? "", /later than start/);
  assert.equal(availabilityError("Yes", 18 * 60, 23 * 60), null);
});

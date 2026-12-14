import assert from "node:assert/strict";
import { test } from "node:test";
import { importRosterCsv } from "../src/import/csv.js";
import { sqliteApp } from "./helpers.js";

const CSV = `
"Guild Banner Character Name","Roster rows, do not edit Discord Name","Class","Primary Role","Preferred Spec","Current Off Spec","Current Level","Time Zone","Mon","Tue","Wed","Thu","Fri","Sat","Sun","Weeknight Start","Weeknight End","Weekend Start","Weekend End","Notes"
"Aelira Moon","aelira","Hunter","Ranged DPS","Beastmaster","Survival","42","Pacific (PT)","Yes","Yes","Yes","Yes","Maybe","Yes","No","6:00 PM","10:00 PM","12:00 PM","10:00 PM","Brings food"
"Borin Stone","borin","Wizard","Tank","Protection","","60","Mountain (MT)","Yes","Yes","Yes","Yes","Yes","No","No","6:00 PM","11:00 PM","","","",""
`.trim();

test("csv import maps legacy windows onto the raid grid and keeps notes private", async () => {
  const ctx = await sqliteApp();
  try {
    const now = new Date("2026-01-15T18:00:00.000Z");
    const result = await importRosterCsv(ctx.repo, CSV, now);
    assert.equal(result.imported, 1);
    assert.equal(result.updated, 0);
    assert.equal(result.errors.length, 1);
    assert.match(result.errors[0]?.message ?? "", /unknown class/);

    const pub = await ctx.repo.listPublicRaiders();
    assert.equal(pub.length, 1);
    const raider = pub[0];
    assert.ok(raider);
    assert.equal(raider.character_name, "Aelira Moon");
    assert.equal(raider.preferred_spec, "Beast Mastery");
    assert.equal(raider.time_zone, "PT");
    assert.equal(raider.level, 42);
    assert.equal(JSON.stringify(pub).includes("Brings food"), false);
    const monday = raider.availability.find((day) => day.day_of_week === 0);
    const friday = raider.availability.find((day) => day.day_of_week === 4);
    const saturday = raider.availability.find((day) => day.day_of_week === 5);
    const sunday = raider.availability.find((day) => day.day_of_week === 6);
    assert.equal(monday?.status, "Yes");
    assert.equal(monday?.start_min, 19 * 60);
    assert.equal(monday?.end_min, 23 * 60);
    assert.equal(friday?.status, "Maybe");
    assert.equal(saturday?.start_min, 18 * 60);
    assert.equal(saturday?.end_min, 23 * 60);
    assert.deepEqual(sunday, { day_of_week: 6, status: "No", start_min: null, end_min: null });

    const admin = await ctx.repo.listAdminRaiders();
    assert.equal(admin[0]?.notes, "Brings food");
    assert.equal(admin[0]?.owner_username, "aelira");
    assert.match(admin[0]?.owner_discord_id ?? "", /^import:aelira$/);

    const again = await importRosterCsv(ctx.repo, CSV, now);
    assert.equal(again.updated, 1);
    assert.equal(again.imported, 0);
  } finally {
    ctx.close();
  }
});

test("discord id column and per-day minutes override the legacy window", async () => {
  const ctx = await sqliteApp();
  try {
    const csv = [
      "Character Name,Discord ID,Discord Name,Class,Primary Role,Preferred Spec,Current Level,Time Zone,Mon,Tue,Wed,Thu,Fri,Sat,Sun,Mon Start,Mon End,Weeknight Start,Weeknight End",
      "Cira Dawn,555,cira,Priest,Healer,Holy,60,ET,Yes,No,No,No,No,No,No,1080,1260,8:00 PM,11:00 PM",
    ].join("\n");
    const result = await importRosterCsv(ctx.repo, csv, new Date("2026-01-15T18:00:00.000Z"));
    assert.deepEqual(result.errors, []);
    const raider = (await ctx.repo.listPublicRaiders())[0];
    assert.equal(raider?.time_zone, "ET");
    assert.equal(raider?.availability[0]?.start_min, 1080);
    assert.equal(raider?.availability[0]?.end_min, 1260);
    assert.equal(raider?.availability[1]?.status, "No");
    const admin = await ctx.repo.listAdminRaiders();
    assert.equal(admin[0]?.owner_discord_id, "555");
  } finally {
    ctx.close();
  }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { ConflictError } from "../src/core/errors.js";
import { SQL } from "../src/db/sql.js";
import { d1App, raiderInput, sqliteApp } from "./helpers.js";

test("public SQL never selects notes or discord identity", () => {
  const sql = SQL.listPublicRaiders.toLowerCase();
  assert.doesNotMatch(sql, /\bnotes\b/);
  assert.doesNotMatch(sql, /discord/);
  assert.doesNotMatch(sql, /username/);
  assert.doesNotMatch(sql, /global_name/);
  assert.match(SQL.listAdminRaiders.toLowerCase(), /\br\.notes\b/);
  assert.match(SQL.listAdminRaiders.toLowerCase(), /owner_discord_id/);
  assert.match(SQL.listAdminRaiders.toLowerCase(), /owner_username/);
});

for (const backend of ["sqlite", "d1"] as const) {
  test(`${backend} repository stores users, raiders, per-day availability, and settings`, async () => {
    const ctx = backend === "sqlite" ? await sqliteApp() : await d1App();
    try {
      assert.equal(await ctx.repo.getSetting("banner_title"), "WoW: Forever");
      const user = await ctx.repo.upsertUser({
        discord_id: "100",
        username: "aelira",
        global_name: "Aelira",
        avatar: null,
        is_officer: false,
      });
      assert.equal(user.is_officer, false);
      const kept = await ctx.repo.upsertUser({
        discord_id: "100",
        username: "aelira-new",
        global_name: null,
        avatar: "abc",
        is_officer: null,
      });
      assert.equal(kept.is_officer, false);
      assert.equal(kept.username, "aelira-new");

      const created = await ctx.repo.createRaider("100", raiderInput({
        notes: "SECRET_NOTE_ALPHA",
        availability: raiderInput().availability.map((day) => day.day_of_week === 0
          ? { ...day, status: "Maybe", start_min: 19 * 60, end_min: 22 * 60 }
          : day),
      }));
      assert.equal(created.availability[0]?.status, "Maybe");
      assert.equal(created.availability[0]?.start_min, 19 * 60);
      assert.equal(created.notes, "SECRET_NOTE_ALPHA");

      const pub = await ctx.repo.listPublicRaiders();
      assert.equal(pub.length, 1);
      assert.equal("notes" in (pub[0] ?? {}), false);
      assert.equal("owner_discord_id" in (pub[0] ?? {}), false);
      assert.equal(JSON.stringify(pub).includes("SECRET_NOTE_ALPHA"), false);
      assert.equal(JSON.stringify(pub).includes("aelira"), false);

      const admin = await ctx.repo.listAdminRaiders();
      assert.equal(admin[0]?.notes, "SECRET_NOTE_ALPHA");
      assert.equal(admin[0]?.owner_username, "aelira-new");
      assert.equal(admin[0]?.owner_discord_id, "100");

      const updated = await ctx.repo.updateRaider(created.id, raiderInput({
        notes: "SECRET_NOTE_ALPHA",
        availability: raiderInput().availability.map((day) => day.day_of_week === 1
          ? { day_of_week: 1, status: "No", start_min: null, end_min: null }
          : day),
      }));
      assert.equal(updated.availability.find((day) => day.day_of_week === 1)?.status, "No");
      assert.equal(updated.availability.find((day) => day.day_of_week === 1)?.start_min, null);

      await ctx.repo.setSetting("banner_title", "Halazzi", "100");
      assert.equal(await ctx.repo.getSetting("banner_title"), "Halazzi");

      await assert.rejects(
        () => ctx.repo.createRaider("100", raiderInput({ character_name: "aelira moon" })),
        (error: unknown) => error instanceof ConflictError,
      );

      await ctx.repo.deleteRaider(created.id);
      assert.equal((await ctx.repo.listPublicRaiders()).length, 0);
      const leftover = await ctx.repo.getRaider(created.id);
      assert.equal(leftover, null);
    } finally {
      ctx.close();
    }
  });
}

test("sqlite rolls back a raider when an availability write fails", async () => {
  const ctx = await sqliteApp();
  try {
    await ctx.repo.upsertUser({
      discord_id: "100",
      username: "aelira",
      global_name: null,
      avatar: null,
      is_officer: false,
    });
    const days = raiderInput().availability;
    const broken = raiderInput({ availability: [...days, { ...days[0]!, day_of_week: 0 }] });
    await assert.rejects(() => ctx.repo.createRaider("100", broken));
    assert.equal(await ctx.repo.findRaiderByName("Aelira Moon"), null);
  } finally {
    ctx.close();
  }
});

import { openSqlite } from "../src/db/sqlite.js";
import type { RaiderInput } from "../src/core/validate.js";

const dbPath = process.argv[2] || process.env.SQLITE_PATH || "./data/roster.sqlite";
const sqlite = openSqlite(dbPath);
await sqlite.migrate();

const existing = await sqlite.repo.listPublicRaiders();
if (existing.length && !process.argv.includes("--force")) {
  console.log(`Database already has ${existing.length} raider(s). Pass --force to add the demo anyway.`);
  sqlite.close();
  process.exit(0);
}

function days(pattern: Array<"Yes" | "Maybe" | "No">, start: number, end: number): RaiderInput["availability"] {
  return pattern.map((status, day) => ({
    day_of_week: day,
    status,
    start_min: status === "No" ? null : start,
    end_min: status === "No" ? null : end,
  }));
}

const demos: Array<{ discordId: string; username: string; raider: RaiderInput }> = [
  {
    discordId: "demo:aelira",
    username: "aelira",
    raider: {
      character_name: "Aelira Moon",
      class_name: "Hunter",
      primary_role: "Ranged DPS",
      preferred_spec: "Beast Mastery",
      off_spec: "Survival",
      spec_notes: null,
      level: 60,
      time_zone: "MT",
      notes: "Demo note — officers only",
      availability: days(["Yes", "Yes", "Yes", "Maybe", "Yes", "Yes", "No"], 18 * 60, 23 * 60),
    },
  },
  {
    discordId: "demo:borin",
    username: "borin",
    raider: {
      character_name: "Borin Stone",
      class_name: "Warrior",
      primary_role: "Tank",
      preferred_spec: "Protection",
      off_spec: "Arms",
      spec_notes: null,
      level: 58,
      time_zone: "PT",
      notes: null,
      availability: days(["Yes", "No", "Yes", "Yes", "Yes", "No", "Maybe"], 19 * 60, 23 * 60),
    },
  },
  {
    discordId: "demo:serah",
    username: "serah",
    raider: {
      character_name: "Serah Light",
      class_name: "Priest",
      primary_role: "Healer",
      preferred_spec: "Holy",
      off_spec: "Discipline",
      spec_notes: null,
      level: 60,
      time_zone: "ET",
      notes: null,
      availability: days(["Maybe", "Yes", "Yes", "Yes", "No", "Yes", "Yes"], 18 * 60, 22 * 60),
    },
  },
  {
    discordId: "demo:thistle",
    username: "thistle",
    raider: {
      character_name: "Thistle Bark",
      class_name: "Druid",
      primary_role: "Melee DPS",
      preferred_spec: "Feral DPS (Cat)",
      off_spec: "Restoration",
      spec_notes: null,
      level: 47,
      time_zone: "CT",
      notes: null,
      availability: days(["Yes", "Yes", "No", "Yes", "Maybe", "Yes", "No"], 20 * 60, 23 * 60),
    },
  },
];

for (const demo of demos) {
  await sqlite.repo.upsertUser({
    discord_id: demo.discordId,
    username: demo.username,
    global_name: null,
    avatar: null,
    is_officer: false,
  });
  const found = await sqlite.repo.findRaiderByName(demo.raider.character_name);
  if (!found) await sqlite.repo.createRaider(demo.discordId, demo.raider);
}
console.log(`Seeded demo roster in ${dbPath}`);
sqlite.close();

import { readFileSync } from "node:fs";
import { importRosterCsv } from "../src/import/csv.js";
import { openSqlite } from "../src/db/sqlite.js";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

const csvPath = arg("--csv");
const dbPath = arg("--db");
if (!csvPath || !dbPath) {
  console.error("Usage: npm run import:csv -- --csv roster.csv --db ./data/roster.sqlite");
  process.exit(1);
}

const sqlite = openSqlite(dbPath);
await sqlite.migrate();
const result = await importRosterCsv(sqlite.repo, readFileSync(csvPath, "utf8"));
sqlite.close();
console.log(JSON.stringify(result, null, 2));
if (result.errors.length) process.exitCode = 1;

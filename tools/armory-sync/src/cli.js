#!/usr/bin/env node
"use strict";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

import { BlizzardClient, BlizzardError, credentialsFromEnv } from "./blizzard.js";
import { NOT_FOUND_STATUS } from "./normalize.js";
import { REGIONS } from "./slug.js";
import { syncAll } from "./sync.js";
import { writeOutput } from "./write.js";

const HELP = `Usage: node src/cli.js [options]

Pull WoW: Forever characters from the Battle.net API.

Options:
  --guild <name>       Guild name. Repeat to pull more than one guild.
  --name <name>        One character, "First Surname". Repeat for more.
  --names <file>       Text file, one "First Surname" (or slug) per line.
  --region <region>    us (default), eu, kr, or tw.
  --locale <locale>    Defaults to en_US, en_GB, ko_KR, or zh_TW.
  --out <dir>          Output directory. Default: data
  --concurrency <n>    Parallel API calls, 1 to 8. Default: 4
  --help               Show this help.

Credentials (environment variables only, never flags):
  BLIZZARD_CLIENT_ID
  BLIZZARD_CLIENT_SECRET

A profile 404 is recorded as "${NOT_FOUND_STATUS}" and does not stop the run.
`;

export function parseNamesList(text) {
  return String(text || "")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

function fail(message) {
  const error = new BlizzardError(message);
  error.usage = true;
  throw error;
}

export function parseCli(argv) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        guild: { type: "string", multiple: true },
        name: { type: "string", multiple: true },
        names: { type: "string" },
        region: { type: "string", default: "us" },
        locale: { type: "string" },
        out: { type: "string", default: "data" },
        concurrency: { type: "string", default: "4" },
        help: { type: "boolean", short: "h", default: false },
      },
      strict: true,
      allowPositionals: false,
    });
  } catch (error) {
    fail(error.message);
  }
  const values = parsed.values;
  if (values.help) return { help: true };
  const concurrency = Number(values.concurrency);
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) {
    fail("--concurrency must be a whole number from 1 to 8.");
  }
  const region = String(values.region || "us").trim().toLowerCase();
  if (!REGIONS.includes(region)) {
    fail(`Unknown region "${values.region}". Use one of: ${REGIONS.join(", ")}.`);
  }
  return {
    help: false,
    guilds: values.guild || [],
    names: values.name || [],
    namesFile: values.names || "",
    region,
    locale: values.locale ? String(values.locale).trim() : "",
    out: values.out,
    concurrency,
  };
}

export async function run(argv, deps = {}) {
  const stdout = deps.stdout || ((line) => process.stdout.write(`${line}\n`));
  const stderr = deps.stderr || ((line) => process.stderr.write(`${line}\n`));
  const env = deps.env || process.env;
  try {
    const args = parseCli(argv);
    if (args.help) {
      stdout(HELP.trimEnd());
      return 0;
    }
    const credentials = credentialsFromEnv(env);
    let fromFile = [];
    if (args.namesFile) {
      try {
        fromFile = parseNamesList(await readFile(args.namesFile, "utf8"));
      } catch (error) {
        if (error?.code === "ENOENT") {
          throw new BlizzardError(`Names file not found: ${args.namesFile}`);
        }
        throw error;
      }
    }
    const names = args.names.concat(fromFile);
    if (!args.guilds.length && !names.length) {
      fail("Pass --guild, --name, or --names. There is no default guild.");
    }
    const client =
      deps.client ||
      new BlizzardClient({
        region: args.region,
        locale: args.locale || undefined,
        clientId: credentials.clientId,
        clientSecret: credentials.clientSecret,
        concurrency: args.concurrency,
        fetch: deps.fetch,
        sleep: deps.sleep,
        now: deps.now,
        maxRetries: deps.maxRetries,
      });
    const result = await syncAll({ client, guilds: args.guilds, names });
    const outDir = path.resolve(deps.cwd || process.cwd(), args.out);
    const written = await writeOutput(outDir, result);
    const { counts } = written;
    stdout(
      `Wrote ${outDir}${path.sep}characters.json (${counts.found} found, ${counts.notFound} ${NOT_FOUND_STATUS}, ${counts.errors} errors).`,
    );
    stdout(`Wrote ${outDir}${path.sep}professions.json (${written.professions.members.length} characters).`);
    if (counts.errors || counts.documentErrors) return 1;
    return 0;
  } catch (error) {
    if (error?.usage) {
      stderr(error.message);
      stderr(HELP.trimEnd());
      return 1;
    }
    stderr(error?.message || String(error));
    return 1;
  }
}

const invoked = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invoked) {
  run(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}

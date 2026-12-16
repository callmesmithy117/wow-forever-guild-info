"use strict";

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { run } from "../src/cli.js";
import { NOT_FOUND_STATUS } from "../src/normalize.js";
import { isTokenCall, jsonResponse, scriptedFetch, tokenResponse } from "./helpers.js";

function capture() {
  const lines = [];
  return { lines, write: (line) => lines.push(line) };
}

test("help does not need credentials", async () => {
  const out = capture();
  const err = capture();
  let called = false;
  const code = await run(["--help"], {
    env: {},
    stdout: out.write,
    stderr: err.write,
    fetch: () => {
      called = true;
      throw new Error("network");
    },
  });
  assert.equal(code, 0);
  assert.equal(called, false);
  assert.match(out.lines.join("\n"), /--guild/);
  assert.equal(err.lines.length, 0);
});

test("missing credentials stop before the network", async () => {
  const err = capture();
  let called = false;
  const code = await run(["--name", "Daxan Windfury"], {
    env: { BLIZZARD_CLIENT_ID: "  ", BLIZZARD_CLIENT_SECRET: "" },
    stdout: () => {},
    stderr: err.write,
    fetch: () => {
      called = true;
      throw new Error("network");
    },
  });
  assert.equal(code, 1);
  assert.equal(called, false);
  assert.match(err.lines.join("\n"), /Missing Blizzard API credentials/);
  assert.match(err.lines.join("\n"), /BLIZZARD_CLIENT_ID/);
});

test("names file and a direct name write both outputs", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "armory-cli-"));
  const namesFile = path.join(dir, "names.txt");
  await writeFile(namesFile, "\uFEFF# comment\r\nEpira Wobbletotem\r\n\r\n", "utf8");
  const api = scriptedFetch((call) => {
    if (isTokenCall(call)) return tokenResponse();
    const url = new URL(call.url);
    if (url.pathname === "/profile/wow/character/epira-wobbletotem") {
      return jsonResponse(404, { code: 404, detail: "Not Found" });
    }
    if (url.pathname === "/profile/wow/character/daxan-windfury") {
      return jsonResponse(200, {
        id: 1,
        name: "Daxan",
        surname: "Windfury",
        name_search: "Daxan Windfury",
        faction: { type: "ALLIANCE", name: "Alliance" },
        race: { name: "Human", id: 1 },
        character_class: { name: "Mage", id: 8 },
        level: 15,
        last_login_timestamp: 1762334100000,
      });
    }
    if (url.pathname.endsWith("/character-media") || url.pathname.endsWith("/hunter-pets")) {
      return jsonResponse(404, { code: 404, detail: "Not Found" });
    }
    if (url.pathname.endsWith("/professions")) {
      return jsonResponse(200, {
        secondaries: [
          {
            profession: { name: "Fishing", id: 356 },
            tiers: [{ skill_points: 1, max_skill_points: 75, known_recipes: [] }],
          },
        ],
      });
    }
    return jsonResponse(200, {});
  });
  const out = capture();
  const err = capture();
  try {
    const code = await run(
      ["--names", namesFile, "--name", "Daxan Windfury", "--region", "us", "--out", "out", "--concurrency", "2"],
      {
        env: { BLIZZARD_CLIENT_ID: "id", BLIZZARD_CLIENT_SECRET: "secret" },
        cwd: dir,
        fetch: api.fetch,
        sleep: async () => {},
        stdout: out.write,
        stderr: err.write,
      },
    );
    assert.equal(code, 0, err.lines.join("\n"));
    const characters = JSON.parse(await readFile(path.join(dir, "out", "characters.json"), "utf8"));
    const bySlug = new Map(characters.characters.map((row) => [row.slug, row]));
    assert.equal(bySlug.get("epira-wobbletotem").status, NOT_FOUND_STATUS);
    assert.equal(bySlug.get("daxan-windfury").class, "Mage");
    assert.equal(bySlug.get("daxan-windfury").level, 15);
    const professions = JSON.parse(await readFile(path.join(dir, "out", "professions.json"), "utf8"));
    assert.equal(professions.members.length, 1);
    assert.equal(professions.members[0].crafts[0].id, "fishing");
    assert.match(out.lines.join("\n"), new RegExp(NOT_FOUND_STATUS));
    assert.equal(api.calls.some((call) => call.url.includes("eu.api.blizzard.com")), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a sub-document that keeps failing is written and exits 1", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "armory-cli-err-"));
  const api = scriptedFetch((call) => {
    if (isTokenCall(call)) return tokenResponse();
    const url = new URL(call.url);
    if (url.pathname === "/profile/wow/character/daxan-windfury") {
      return jsonResponse(200, {
        id: 1,
        name: "Daxan",
        surname: "Windfury",
        name_search: "Daxan Windfury",
        character_class: { name: "Mage", id: 8 },
        level: 20,
      });
    }
    if (url.pathname.endsWith("/equipment")) return jsonResponse(500, { detail: "unavailable" });
    return jsonResponse(200, {});
  });
  const err = capture();
  try {
    const code = await run(["--name", "Daxan Windfury", "--out", "out"], {
      env: { BLIZZARD_CLIENT_ID: "id", BLIZZARD_CLIENT_SECRET: "secret" },
      cwd: dir,
      fetch: api.fetch,
      sleep: async () => {},
      maxRetries: 1,
      stdout: () => {},
      stderr: err.write,
    });
    assert.equal(code, 1);
    const characters = JSON.parse(await readFile(path.join(dir, "out", "characters.json"), "utf8"));
    assert.equal(characters.characters[0].status, "ok");
    assert.equal(characters.characters[0].documentErrors[0].document, "equipment");
    assert.equal(characters.counts.documentErrors, 1);
    const equipmentCalls = api.calls.filter((call) => call.url.includes("/equipment"));
    assert.equal(equipmentCalls.length, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("unknown region and a missing names file are errors", async () => {
  const err = capture();
  const regionCode = await run(["--region", "cn", "--name", "Daxan Windfury"], {
    env: { BLIZZARD_CLIENT_ID: "id", BLIZZARD_CLIENT_SECRET: "secret" },
    stdout: () => {},
    stderr: err.write,
    fetch: () => {
      throw new Error("network");
    },
  });
  assert.equal(regionCode, 1);
  assert.match(err.lines.join("\n"), /Unknown region/);

  const missing = capture();
  const fileCode = await run(["--names", "does-not-exist.txt"], {
    env: { BLIZZARD_CLIENT_ID: "id", BLIZZARD_CLIENT_SECRET: "secret" },
    stdout: () => {},
    stderr: missing.write,
    fetch: () => {
      throw new Error("network");
    },
  });
  assert.equal(fileCode, 1);
  assert.match(missing.lines.join("\n"), /Names file not found/);
});

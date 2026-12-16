"use strict";

import assert from "node:assert/strict";
import test from "node:test";

import { characterSlug, defaultLocale, guildSlug, isSafeSlug } from "../src/slug.js";

test("character slug joins first name and surname", () => {
  assert.equal(characterSlug("Daxan Windfury"), "daxan-windfury");
  assert.equal(characterSlug("  Edwin Van Cleef  "), "edwin-van-cleef");
  assert.equal(characterSlug("daxan-windfury"), "daxan-windfury");
  assert.equal(characterSlug("Sédexus Shimizu"), "sédexus-shimizu");
  assert.equal(characterSlug("Kel'Thuzad Dark"), "kel'thuzad-dark");
});

test("character slug rejects a single name", () => {
  assert.throws(() => characterSlug("Daxan"), /surname/);
  assert.throws(() => characterSlug("   "), /empty/i);
});

test("guild slug hyphenates the name", () => {
  assert.equal(guildSlug("Legends of Azeroth"), "legends-of-azeroth");
  assert.equal(guildSlug("legends-of-azeroth"), "legends-of-azeroth");
});

test("storage slugs cannot escape the output directory", () => {
  assert.equal(isSafeSlug("daxan-windfury"), true);
  assert.equal(isSafeSlug("sédexus-shimizu"), true);
  assert.equal(isSafeSlug("kel'thuzad-dark"), true);
  assert.equal(isSafeSlug("../etc/passwd"), false);
  assert.equal(isSafeSlug(".."), false);
  assert.equal(isSafeSlug("a/b"), false);
  assert.equal(isSafeSlug(""), false);
});

test("default locale follows the region", () => {
  assert.equal(defaultLocale("us"), "en_US");
  assert.equal(defaultLocale("eu"), "en_GB");
  assert.equal(defaultLocale("kr"), "ko_KR");
  assert.equal(defaultLocale("tw"), "zh_TW");
});

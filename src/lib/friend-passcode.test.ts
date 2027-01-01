import assert from "node:assert/strict";
import test from "node:test";
import { hashPasscode, normalizePasscode, validatePasscode, verifyPasscode } from "./friend-passcode";

test("normalizePasscode trims surrounding whitespace", () => {
  assert.equal(normalizePasscode("  1234  "), "1234");
});

test("validatePasscode rejects too short, whitespace-only, and too long values", () => {
  assert.equal(validatePasscode("").ok, false);
  assert.equal(validatePasscode("123").ok, false);
  assert.equal(validatePasscode("   12   ").ok, false);
  assert.equal(validatePasscode("a".repeat(129)).ok, false);
});

test("validatePasscode accepts 4-digit PIN and full password with trimming", () => {
  assert.deepEqual(validatePasscode(" 1234 "), { ok: true, value: "1234" });
  assert.deepEqual(validatePasscode("hemmelig-kode-2026!"), { ok: true, value: "hemmelig-kode-2026!" });
});

test("hashPasscode and verifyPasscode round-trip with random salts", () => {
  const h1 = hashPasscode("4821");
  const h2 = hashPasscode("4821");
  assert.notEqual(h1, h2);
  assert.match(h1, /^scrypt:v1:[0-9a-f]{32}:[0-9a-f]{128}$/);
  assert.equal(verifyPasscode("4821", h1), true);
  assert.equal(verifyPasscode(" 4821 ", h1), true);
  assert.equal(verifyPasscode("4822", h1), false);

  const pwHash = hashPasscode("vores-venskab-æøå");
  assert.equal(verifyPasscode("vores-venskab-æøå", pwHash), true);
  assert.equal(verifyPasscode("vores-venskab-aeoa", pwHash), false);
});

test("verifyPasscode rejects null, undefined, and malformed hashes", () => {
  assert.equal(verifyPasscode("1234", null), false);
  assert.equal(verifyPasscode("1234", undefined), false);
  assert.equal(verifyPasscode("1234", ""), false);
  assert.equal(verifyPasscode("1234", "plain:1234"), false);
  assert.equal(verifyPasscode("1234", "scrypt:v1:deadbeef:deadbeef"), false);
});

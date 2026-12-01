import assert from "node:assert/strict";
import test from "node:test";
import { duplicateReasons, parseContactLines } from "./contact-import";

test("parses tab-separated contacts without requiring contact details", () => {
  assert.deepEqual(parseContactLines("  Ada  Lovelace \t ADA@example.org \t +45 12 34 \nGrace\t\t"), [
    { name: "Ada Lovelace", email: "ada@example.org", phone: "+45 12 34" },
    { name: "Grace", email: "", phone: "" },
  ]);
});

test("rejects malformed or oversized input rather than silently dropping it", () => {
  assert.throws(() => parseContactLines("Ada\tinvalid"));
  assert.throws(() => parseContactLines("\tada@example.org"));
  assert.throws(() => parseContactLines("Ada\t\t\textra"));
  assert.throws(() => parseContactLines(Array(201).fill("Ada").join("\n")));
});

test("identifies conservative matches without matching empty contact details", () => {
  const contact = { name: " Ada  Lovelace ", email: "ADA@example.org", phone: "+45 12-34" };
  assert.deepEqual(duplicateReasons(contact, [
    { name: "ada lovelace", email: "other@example.org", phone: null },
    { name: "Other", email: "ada@example.org", phone: "+45 (12) 34" },
  ]), ["navn", "e-mail", "telefon"]);
  assert.deepEqual(duplicateReasons(
    { name: "Ada", email: "", phone: "" },
    [{ name: "Grace", email: null, phone: null }],
  ), []);
});

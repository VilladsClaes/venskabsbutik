import assert from "node:assert/strict";
import test from "node:test";
import { duplicateReasons, parseContactLines, sanitizeContact } from "./contact-import";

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
  assert.throws(() => parseContactLines(Array(501).fill("Ada").join("\n")));
});

test("sanitizes contacts from external sources so they always validate", () => {
  assert.deepEqual(
    sanitizeContact({ name: "  Ada\n Lovelace ", email: " ADA@example.org ", phone: " +45 12 34 " }),
    { name: "Ada Lovelace", email: "ada@example.org", phone: "+45 12 34" },
  );
  assert.deepEqual(
    sanitizeContact({ name: "Ada", email: "ikke-en-mail", phone: "1".repeat(41) }),
    { name: "Ada", email: "", phone: "" },
  );
  const longName = "A".repeat(150);
  assert.equal(sanitizeContact({ name: longName, email: "", phone: "" })?.name.length, 120);
  assert.equal(sanitizeContact({ name: "   ", email: "", phone: "" }), null);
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

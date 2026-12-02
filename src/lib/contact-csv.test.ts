import assert from "node:assert/strict";
import test from "node:test";
import { mapContactCsv, parseContactCsv } from "./contact-csv";

test("maps selected columns from a quoted Google-style CSV without importing other fields", () => {
  const csv = parseContactCsv('\uFEFFFirst Name,Last Name,E-mail 1 - Value,Phone 1 - Value,Notes\r\n"Ada, A.",Lovelace,ADA@example.org,"+45 12 34","private, note"\r\n');
  assert.deepEqual(mapContactCsv(csv, { name: "0", surname: "1", email: "2", phone: "3" }), [
    { name: "Ada, A. Lovelace", email: "ada@example.org", phone: "+45 12 34" },
  ]);
});

test("supports semicolon exports and optional fields", () => {
  const csv = parseContactCsv('First Name;Last Name;E-mail Address\r\nGrace;Hopper;\r\n');
  assert.deepEqual(mapContactCsv(csv, { name: "0", surname: "1", email: "2", phone: "" }), [
    { name: "Grace Hopper", email: "", phone: "" },
  ]);
});

test("rejects malformed, oversized and invalid data without dropping rows", () => {
  assert.throws(() => parseContactCsv('Name,Email\n"Broken,email'));
  assert.throws(() => parseContactCsv('Name,Email\nAda'));
  assert.throws(() => parseContactCsv(`Name,Email\n${Array(201).fill("Ada,").join("\n")}`));
  const csv = parseContactCsv("Name,Email\nAda,invalid");
  assert.throws(() => mapContactCsv(csv, { name: "0", surname: "", email: "1", phone: "" }));
  assert.throws(() => mapContactCsv(csv, { name: "0", surname: "", email: "0", phone: "" }));
  assert.throws(() => mapContactCsv(csv, { name: "", surname: "", email: "", phone: "" }));
});

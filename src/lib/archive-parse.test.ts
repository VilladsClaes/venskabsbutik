import assert from "node:assert/strict";
import test from "node:test";
import {
  createSmsXmlParser,
  detectXmlKind,
  hasContactName,
  isCallCsv,
  parseCallCsv,
  parseCallXml,
  createSummarizer,
  parseFacebookFriends,
  parseFacebookThreads,
  parseMbox,
  parseSmsXml,
  parseStoredMessages,
  summarizeMessages,
} from "./archive-parse";

test("reads SMS Backup & Restore XML and counts sent and received", () => {
  const xml = `<?xml version="1.0"?><smses count="2">
    <sms address="+45 12 34 56 78" contact_name="Ada &amp; co" date="1230768000000" type="1" body="Hej"/>
    <sms address="+45 12 34 56 78" contact_name="Ada &amp; co" date="1233446400000" type="2" body="Hej igen"/>
    <sms address="" date="1233446400000" type="2"/>
  </smses>`;
  const summary = summarizeMessages(parseSmsXml(xml));
  assert.equal(summary.length, 1);
  assert.equal(summary[0].name, "Ada & co");
  assert.equal(summary[0].messageCount, 2);
  assert.equal(summary[0].sentCount, 1);
  assert.equal(summary[0].receivedCount, 1);
  assert.deepEqual(summary[0].years, { "2009": 2 });
  assert.equal(summary[0].phone, "+45 12 34 56 78");
});

test("finds the owner of an mbox from the most used sender", () => {
  const mbox = [
    "From me@example.org Mon Jan 1 00:00:00 2024",
    "From: Me <me@example.org>",
    "To: Ada <ada@example.org>",
    "Date: Mon, 1 Jan 2024 10:00:00 +0000",
    "",
    "Hej",
    "",
    "From ada@example.org Mon Jan 2 00:00:00 2024",
    "From: Ada <ada@example.org>",
    "To: Me <me@example.org>",
    "Date: Tue, 2 Jan 2024 10:00:00 +0000",
    "",
    "Hej igen",
    "",
    "From me@example.org Mon Jan 3 00:00:00 2024",
    "From: Me <me@example.org>",
    "To: Ada <ada@example.org>",
    "Date: Wed, 3 Jan 2024 10:00:00 +0000",
    "",
    "Sidste",
    "",
  ].join("\n");
  const summary = summarizeMessages(parseMbox(mbox));
  assert.equal(summary.length, 1);
  assert.equal(summary[0].email, "ada@example.org");
  assert.equal(summary[0].messageCount, 3);
  assert.equal(summary[0].sentCount, 2);
  assert.equal(summary[0].receivedCount, 1);
  assert.equal(summary[0].firstAt, "2024-01-01");
  assert.equal(summary[0].lastAt, "2024-01-03");
});

test("reads Facebook friends in old and new export formats", () => {
  assert.deepEqual(parseFacebookFriends('{"friends_v2":[{"name":" Ada "},{"name":"ada"},{"name":""}]}'), [
    { name: "Ada", email: "", phone: "" },
  ]);
  assert.deepEqual(parseFacebookFriends('{"friends":[{"name":"Grace"}]}'), [{ name: "Grace", email: "", phone: "" }]);
  assert.throws(() => parseFacebookFriends("not json"));
});

test("reads Facebook message threads and counts the other person", () => {
  const thread = JSON.stringify({
    participants: [{ name: "Villads" }, { name: "Ada" }],
    title: "Ada",
    messages: [
      { sender_name: "Villads", timestamp_ms: 1704067200000 },
      { sender_name: "Ada", timestamp_ms: 1704153600000 },
      { sender_name: "Ada", timestamp_ms: 1704240000000 },
    ],
  });
  const summary = summarizeMessages(parseFacebookThreads([thread]));
  assert.equal(summary.length, 1);
  assert.equal(summary[0].name, "Ada");
  assert.equal(summary[0].messageCount, 3);
  assert.equal(summary[0].sentCount, 1);
  assert.equal(summary[0].receivedCount, 2);
  assert.deepEqual(summary[0].years, { "2024": 3 });
});

test("streams SMS XML in small chunks and skips MMS attachments and group messages", () => {
  const xml = `<?xml version="1.0"?><smses count="4">
    <sms address="+4512345678" contact_name="Ada" date="1230768000000" type="1" body="a &gt; b"/>
    <mms address="+4512345678" contact_name="Ada" date="1233446400000" msg_box="2">
      <parts><part ct="image/jpeg" data="${"QUJD".repeat(500)}"/></parts>
    </mms>
    <mms address="+4512345678~+4587654321" date="1233446400000" msg_box="1"><parts/></mms>
    <sms address="+4587654321" contact_name="(Unknown)" date="1233446400000" type="2" body="x > y"/>
  </smses>`;
  const parser = createSmsXmlParser();
  const summarizer = createSummarizer();
  for (let i = 0; i < xml.length; i += 7) for (const m of parser.push(xml.slice(i, i + 7))) summarizer.add(m);
  const summary = summarizer.result();
  assert.equal(summary.length, 2);
  assert.equal(summary[0].name, "Ada");
  assert.equal(summary[0].messageCount, 2);
  assert.equal(summary[0].sentCount, 1);
  assert.equal(summary[1].name, "+4587654321");
  assert.equal(summary[1].sentCount, 1);
});

test("treats Danish numbers with and without country code as one person", () => {
  const xml = `<sms address="12345678" contact_name="Ada" date="1230768000000" type="1"/>
    <sms address="+45 12 34 56 78" contact_name="Ada" date="1230768000000" type="2"/>
    <sms address="004512345678" date="1230768000000" type="1"/>`;
  const summary = summarizeMessages(parseSmsXml(xml));
  assert.equal(summary.length, 1);
  assert.equal(summary[0].handle, "+4512345678");
  assert.equal(summary[0].messageCount, 3);
});

test("skips SMS addresses that are long chat ids rather than phone numbers", () => {
  const xml = `<sms address="${"a1".repeat(30)}" contact_name="Bot" date="1230768000000" type="1"/>`;
  assert.equal(parseSmsXml(xml).length, 0);
});

test("counts only answered calls from the call log and tells call and SMS backups apart", () => {
  const xml = `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><calls count="5">
    <call number="+4512345678" duration="120" date="1230768000000" type="1" contact_name="Ada" />
    <call number="12345678" duration="30" date="1233446400000" type="2" contact_name="Ada" />
    <call number="+4512345678" duration="0" date="1233446400000" type="2" contact_name="Ada" />
    <call number="+4512345678" duration="0" date="1233446400000" type="3" contact_name="Ada" />
    <call number="+4512345678" duration="5" date="1233446400000" type="5" contact_name="Ada" />
  </calls>`;
  const summary = summarizeMessages(parseCallXml(xml));
  assert.equal(summary.length, 1);
  assert.equal(summary[0].messageCount, 2);
  assert.equal(summary[0].sentCount, 1);
  assert.equal(detectXmlKind(xml), "calls");
  assert.equal(detectXmlKind(`<?xml version="1.0"?><smses count="1">`), "sms");
  assert.equal(detectXmlKind("<foo/>"), null);
});

test("reads the Danish call CSV and counts only answered calls", () => {
  const csv = [
    "﻿\"Type\",\"Dato\",\"Navn / Nummer\",\"Varighed\"",
    "\"Udgående\",\"5. dec. 2026 22.22.11\",\"Ada Lovelace (+4512345678)\",\"0 sekunder\"",
    "\"Indgående\",\"5. dec. 2026 10.55.58\",\"Ada Lovelace (+4512345678)\",\"98 sekunder\"",
    "\"Udgående\",\"3. maj 2026 09.01.02\",\"12345678\",\"1 minut 5 sekunder\"",
    "\"Mistet\",\"4. maj 2026 09.01.02\",\"Ada Lovelace (+4512345678)\",\"0 sekunder\"",
    "\"Ukendt\",\"4. maj 2026 09.01.02\",\"+4587654321\",\"12 sekunder\"",
  ].join("\r\n");
  assert.equal(isCallCsv(csv), true);
  assert.equal(isCallCsv("name,email\n"), false);
  const summary = summarizeMessages(parseCallCsv(csv));
  assert.equal(summary.length, 1);
  assert.equal(summary[0].name, "Ada Lovelace");
  assert.equal(summary[0].messageCount, 2);
  assert.equal(summary[0].sentCount, 1);
  assert.deepEqual(summary[0].years, { "2026": 2 });
  assert.equal(summary[0].firstAt, "2026-05-03");
});

test("keeps the SMS text with each message, sorted by time", () => {
  const xml = `<sms address="+4512345678" contact_name="Ada" date="1233446400000" type="2" body="Hej &amp; godnat"/>
    <sms address="+4512345678" contact_name="Ada" date="1230768000000" type="1" body="Hej"/>`;
  const summary = summarizeMessages(parseSmsXml(xml));
  assert.deepEqual(summary[0].messages, [
    { at: 1230768000000, out: false, text: "Hej" },
    { at: 1233446400000, out: true, text: "Hej & godnat" },
  ]);
});

test("reads Facebook message text and repairs double-encoded Danish letters", () => {
  const thread = JSON.stringify({
    participants: [{ name: "Villads" }, { name: "Ada" }],
    title: "Ada",
    messages: [
      { sender_name: "Villads", timestamp_ms: 1704067200000, content: "Kan du g\u00c3\u00b8re mig en tjeneste?" },
      { sender_name: "Ada", timestamp_ms: 1704153600000 },
    ],
  });
  const summary = summarizeMessages(parseFacebookThreads([thread]));
  assert.deepEqual(summary[0].messages, [
    { at: 1704067200000, out: true, text: "Kan du gøre mig en tjeneste?" },
    { at: 1704153600000, out: false, text: "" },
  ]);
});

test("keeps the mail body and decodes quoted-printable", () => {
  const mbox = [
    "From me@example.org Mon Jan 1 00:00:00 2024",
    "From: Me <me@example.org>",
    "To: Ada <ada@example.org>",
    "Date: Mon, 1 Jan 2024 10:00:00 +0000",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: quoted-printable",
    "",
    "Hej med dig=2C",
    "vi ses s=C3=A5",
    "",
  ].join("\n");
  const messages = parseMbox(mbox);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].text, "Hej med dig,\nvi ses så");
});

test("prefers the plain text part in multipart/alternative and skips attachments", () => {
  const mbox = [
    "From Me <me@example.org> Mon Jan 1 00:00:00 2024",
    "From: Me <me@example.org>",
    "To: Ada <ada@example.org>",
    "Date: Mon, 1 Jan 2024 10:00:00 +0000",
    'Content-Type: multipart/mixed; boundary="mix-123"',
    "",
    "This is a multi-part message in MIME format.",
    "--mix-123",
    'Content-Type: multipart/alternative; boundary="alt-456"',
    "",
    "--alt-456",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: quoted-printable",
    "",
    "Hej Ada=2C",
    "vi ses s=C3=A5",
    "--alt-456",
    "Content-Type: text/html; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    "PHA+SGVqIGZvcmtldHQ8L3A+",
    "--alt-456--",
    "--mix-123",
    "Content-Type: application/pdf; name=\"brev.pdf\"",
    "Content-Transfer-Encoding: base64",
    "Content-Disposition: attachment; filename=\"brev.pdf\"",
    "",
    "JVBERi0xLjQKJcOkw7zDtsOfCg==",
    "--mix-123--",
    "",
  ].join("\n");
  const messages = parseMbox(mbox);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].text, "Hej Ada,\nvi ses så");
});

test("decodes a base64 text body with Danish letters and used charset", () => {
  const base64 = Buffer.from("Hej med dig – vi ses på lørdag", "utf-8").toString("base64");
  const mbox = [
    "From Me <me@example.org> Mon Jan 1 00:00:00 2024",
    "From: Me <me@example.org>",
    "To: Ada <ada@example.org>",
    "Date: Mon, 1 Jan 2024 10:00:00 +0000",
    "Content-Type: text/plain; charset=\"utf-8\"",
    "Content-Transfer-Encoding: base64",
    "",
    base64.slice(0, 16),
    base64.slice(16),
    "",
  ].join("\n");
  const messages = parseMbox(mbox);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].text, "Hej med dig – vi ses på lørdag");
});

test("decodes quoted-printable latin1 and falls back to html when there is no plain text", () => {
  const mbox = [
    "From Me <me@example.org> Mon Jan 1 00:00:00 2024",
    "From: Me <me@example.org>",
    "To: Ada <ada@example.org>",
    "Date: Mon, 1 Jan 2024 10:00:00 +0000",
    'Content-Type: multipart/related; boundary="rel-1"',
    "",
    "--rel-1",
    "Content-Type: text/plain; charset=iso-8859-1",
    "Content-Transfer-Encoding: quoted-printable",
    "",
    "K=E6re Ada =E6",
    "--rel-1",
    "Content-Type: image/png; name=\"billede.png\"",
    "Content-Transfer-Encoding: base64",
    "Content-ID: <img1>",
    "",
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "--rel-1--",
    "",
    "From Me <me@example.org> Tue Jan 2 00:00:00 2024",
    "From: Me <me@example.org>",
    "To: Ada <ada@example.org>",
    "Date: Tue, 2 Jan 2024 10:00:00 +0000",
    "Content-Type: text/html; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from("<p>Hej&nbsp;<b>Ada</b></p><p>Fra &amp; til</p>", "utf-8").toString("base64"),
    "",
  ].join("\n");
  const messages = parseMbox(mbox);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].text, "Kære Ada æ");
  assert.equal(messages[1].text, "Hej Ada\nFra & til");
});

test("keeps mboxrd escaped From-lines and ignores a text attachment", () => {
  const mbox = [
    "From Me <me@example.org> Mon Jan 1 00:00:00 2024",
    "From: Me <me@example.org>",
    "To: Ada <ada@example.org>",
    "Date: Mon, 1 Jan 2024 10:00:00 +0000",
    "Content-Type: multipart/mixed; boundary=abc",
    "",
    "--abc",
    "Content-Type: text/plain; charset=utf-8",
    "",
    ">From strand til skov",
    "--abc",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Disposition: attachment; filename=note.txt",
    "",
    "Vedhæftet tekst",
    "--abc--",
    "",
  ].join("\r\n");
  const messages = parseMbox(mbox);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].text, "From strand til skov");
});

test("reads stored messages back and ignores broken entries", () => {
  assert.deepEqual(parseStoredMessages('[{"at":1,"out":true,"text":"Hej"},{"at":"x"},null]'), [
    { at: 1, out: true, text: "Hej" },
  ]);
  assert.deepEqual(parseStoredMessages("ikke json"), []);
  assert.deepEqual(parseStoredMessages(""), []);
});

test("tells real contact names from bare numbers", () => {
  assert.equal(hasContactName({ name: "Ada", phone: "+4512345678" }), true);
  assert.equal(hasContactName({ name: "+4512345678", phone: "+4512345678" }), false);
  assert.equal(hasContactName({ name: "+45 12 34 56 78", phone: "+4512345678" }), false);
});

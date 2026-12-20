import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeConversations,
  genericGiftIdeas,
  suggestGifts,
  type GiftProduct,
  type SourcedMessage,
} from "./conversation-insights";
import { BIRTH } from "./birthday";

const NOW = Date.UTC(2026, 5, 15, 12);
const msg = (source: SourcedMessage["source"], at: string, out: boolean, text: string): SourcedMessage => ({
  source,
  at: new Date(at).getTime(),
  out,
  text,
});

test("samler år, temaer, citater og et udkast til årsbrevet", () => {
  const messages: SourcedMessage[] = [
    msg("sms", "2024-02-01T10:00:00Z", false, "Hej! Kan du huske skovturen ved søen? Det var den sjoveste skovtur."),
    msg("sms", "2024-03-01T10:00:00Z", true, "Ja, jeg elsker den skovtur. Vi skal snart i skoven igen!"),
    msg("email", "2024-04-01T10:00:00Z", false, "Tak for kaffen i sidste uge. Hyggeligt at se dig."),
    msg("email", "2025-05-01T10:00:00Z", true, "Tillykke med fødselsdagen! Kaffen står klar."),
    msg("email", "2025-06-01T10:00:00Z", false, "Kaffe og kage lyder skønt."),
  ];
  const a = analyzeConversations(messages, { now: NOW });
  assert.equal(a.overview.total, 5);
  assert.equal(a.overview.firstYear, 2024);
  assert.equal(a.overview.lastYear, 2025);
  assert.match(a.overview.summary, /2 år, fra 2024 til 2025/);
  assert.ok(a.years.length === 2);
  const y2024 = a.years.find((y) => y.year === 2024)!;
  assert.equal(y2024.count, 3);
  assert.equal(y2024.sources.length, 2);
  assert.equal(y2024.singleSource, false);
  assert.ok(y2024.themes.some((t) => t.term === "skovtur"));
  assert.ok(y2024.highlight);
  assert.match(y2024.draft, /2024 skrev vi sammen 3 gange/);
  assert.match(y2024.draft, /Tak for 2024\./);
  const y2025 = a.years.find((y) => y.year === 2025)!;
  assert.equal(y2025.sources[0].source, "email");
  assert.ok(!y2025.themes.some((t) => t.term === "og"));
  assert.ok(a.coverage.find((c) => c.year === 2019) === undefined);
});

test("finder tilbagevendende temaer og inside jokes uden almindelige ord", () => {
  const messages: SourcedMessage[] = [
    msg("sms", "2023-01-01T10:00:00Z", false, "Kan du huske den skøre pingvinjoke?"),
    msg("sms", "2023-02-01T10:00:00Z", true, "Kan du huske da pingvinen dansede?"),
    msg("sms", "2023-03-01T10:00:00Z", false, "Pingvinen og skøre pingvinjoke igen."),
  ];
  const a = analyzeConversations(messages, { now: NOW });
  assert.ok(a.themes.some((t) => t.term === "pingvinen"));
  assert.ok(a.phrases.some((p) => p.term === "kan du huske" && p.count === 2));
  assert.ok(!a.themes.some((t) => t.term === "jeg"));
});

test("foreslår perioder i Villads' alder og øjeblikke ud fra samtalerne", () => {
  const messages: SourcedMessage[] = [
    msg("sms", "2018-05-01T10:00:00Z", false, "Første besked i 2018."),
    msg("sms", "2019-05-01T10:00:00Z", true, "Vi skriver sammen i 2019."),
    msg("sms", "2020-05-01T10:00:00Z", false, "Og igen i 2020."),
    msg("sms", "2024-05-01T10:00:00Z", true, "Nyt kapitel i 2024."),
  ];
  const a = analyzeConversations(messages, { now: NOW });
  assert.equal(a.periods.length, 2);
  const first = a.periods[0];
  assert.equal(first.fromAge, 2018 - BIRTH.year);
  assert.equal(first.toAge, 2020 - BIRTH.year);
  assert.equal(first.fromYear, 2018);
  assert.match(first.label, /2018–2020/);
  const second = a.periods[1];
  assert.equal(second.fromYear, 2024);
  assert.equal(second.toAge, 2024 - BIRTH.year);
  assert.ok(a.moments.some((m) => m.title === "Første samtale i arkivet"));
  // Ved lige mange beskeder vælges det nyeste år
  assert.ok(a.moments.some((m) => m.title === "Det år vi skrev mest sammen" && m.date === "2024"));
  assert.ok(a.moments.some((m) => m.title === "Seneste samtale i arkivet"));
});

test("viser dækning og hvilke år der kun bygger på én kilde", () => {
  const messages: SourcedMessage[] = [
    msg("sms", "2022-01-01T10:00:00Z", false, "En SMS."),
    msg("sms", "2022-02-01T10:00:00Z", true, "En SMS mere."),
    msg("email", "2022-03-01T10:00:00Z", false, "En mail."),
    msg("sociale_medier", "2023-03-01T10:00:00Z", false, "En besked på Facebook."),
  ];
  const a = analyzeConversations(messages, { now: NOW });
  const c2022 = a.coverage.find((c) => c.year === 2022)!;
  assert.equal(c2022.singleSource, false);
  assert.deepEqual(c2022.missing, ["sociale_medier"]);
  const c2023 = a.coverage.find((c) => c.year === 2023)!;
  assert.equal(c2023.singleSource, true);
  assert.deepEqual(c2023.missing.sort(), ["email", "sms"]);
});

test("foreslår opfølgning på emner fra 2–18 måneder siden", () => {
  const messages: SourcedMessage[] = [
    msg("sms", "2026-04-01T10:00:00Z", false, "Jeg glæder mig til at starte på nyt job i maj."),
    msg("sms", "2026-12-01T10:00:00Z", false, "Glæder mig til nyt job næste år."),
    msg("sms", "2021-01-01T10:00:00Z", false, "Jeg glæder mig til nyt job."),
  ];
  // I marts 2026 ligger april i fremtiden og december endnu længere fremme; 2021 er for gammelt
  const early = analyzeConversations(messages, { now: Date.UTC(2026, 2, 1) });
  assert.deepEqual(early.followUps, []);
  const a = analyzeConversations(messages, { now: NOW });
  assert.equal(a.followUps.length, 1);
  assert.match(a.followUps[0].text, /nyt job/);
  assert.match(a.followUps[0].suggestion, /april 2026/);
});

test("matcher temaer til butikkens produkter og til generelle gaveidéer", () => {
  const messages: SourcedMessage[] = [
    msg("sms", "2025-01-01T10:00:00Z", false, "Skal vi tage i skoven på søndag? Elsker skovture."),
    msg("sms", "2025-01-02T10:00:00Z", true, "Ja, en tur i skoven og en god kaffe bagefter."),
    msg("sms", "2025-01-03T10:00:00Z", false, "Skoven og kaffen lyder perfekt."),
  ];
  const a = analyzeConversations(messages, { now: NOW });
  const products: GiftProduct[] = [
    {
      id: 1,
      slug: "skovtur",
      name: "Skovtur",
      emoji: "🌲",
      tagline: "En tur i skoven",
      summary: "Gå en tur i skoven sammen",
      description: "",
      goodFor: ["natur", "venner"],
    },
    {
      id: 2,
      slug: "kagemand",
      name: "Kagemand",
      emoji: "🎂",
      tagline: "En kage til festen",
      summary: "Kage med flag",
      description: "",
      goodFor: ["fødselsdag"],
    },
  ];
  const gifts = suggestGifts(a.themes, products);
  assert.equal(gifts.length, 1);
  assert.equal(gifts[0].product.slug, "skovtur");
  assert.ok(gifts[0].matched.length > 0);
  assert.ok(gifts[0].quote?.text.toLowerCase().includes("skov"));
  const generic = genericGiftIdeas(a.themes);
  assert.ok(generic.some((g) => /skov/.test(g.idea)));
  assert.ok(generic.some((g) => /kaffe/.test(g.idea)));
});

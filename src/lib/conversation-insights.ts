import type { InteractionSource } from "@/db/schema";
import type { StoredMessage } from "./archive-parse";
import { BIRTH } from "./birthday";

/**
 * Analyse af de gemte samtaler. Alt her er forslag, som brugeren selv vælger at gemme.
 * Intet gemmes i databasen, før brugeren trykker på en gem-knap.
 */

export type SourcedMessage = StoredMessage & { source: InteractionSource };

export type InsightQuote = { at: number; out: boolean; source: InteractionSource; text: string };

export type ThemeInsight = { term: string; count: number; quote: InsightQuote | null };

export type CoverageSource = { source: InteractionSource; count: number };

export type YearInsight = {
  year: number;
  count: number;
  sent: number;
  received: number;
  sources: CoverageSource[];
  singleSource: boolean;
  missing: InteractionSource[];
  themes: ThemeInsight[];
  quotes: InsightQuote[];
  highlight: InsightQuote | null;
  draft: string;
};

export type GiftProduct = {
  id: number;
  slug: string;
  name: string;
  emoji: string;
  tagline: string;
  summary: string;
  description: string;
  goodFor: string[];
};

export type GiftSuggestion = { product: GiftProduct; matched: string[]; quote: InsightQuote | null };

export type GenericGiftIdea = { idea: string; matched: string; quote: InsightQuote | null };

export type PeriodSuggestion = {
  fromAge: number;
  toAge: number | null;
  intensity: number;
  label: string;
  fromYear: number;
  toYear: number;
  count: number;
  reason: string;
};

export type MomentSuggestion = {
  date: string;
  kind: "samtale" | "beskeder";
  source: InteractionSource;
  title: string;
  body: string;
};

export type CoverageYear = {
  year: number;
  total: number;
  sources: CoverageSource[];
  missing: InteractionSource[];
  singleSource: boolean;
};

export type FollowUpSuggestion = { at: number; text: string; suggestion: string };

export type Overview = {
  total: number;
  sent: number;
  received: number;
  firstAt: number | null;
  lastAt: number | null;
  firstYear: number | null;
  lastYear: number | null;
  topSource: InteractionSource | null;
  summary: string;
  themes: ThemeInsight[];
  quotes: InsightQuote[];
};

export type ConversationAnalysis = {
  overview: Overview;
  years: YearInsight[];
  themes: ThemeInsight[];
  phrases: ThemeInsight[];
  periods: PeriodSuggestion[];
  moments: MomentSuggestion[];
  coverage: CoverageYear[];
  followUps: FollowUpSuggestion[];
};

export type FriendInsightsData = ConversationAnalysis & {
  gifts: GiftSuggestion[];
  genericGifts: GenericGiftIdea[];
};

export const SOURCE_LABEL: Record<string, string> = {
  sms: "SMS",
  email: "E-mail",
  sociale_medier: "Facebook",
};

export const CONVERSATION_SOURCES: InteractionSource[] = ["sms", "email", "sociale_medier"];

const DAY = 24 * 60 * 60 * 1000;

const STOPWORDS = new Set(
  `og i at det en et den til er som på de med han af for ikke der var mig sig men os op man om hans hvor eller hvad skal selv her alle vil blev kunne ind når være dog noget have jo deres efter ned skulle denne end dette mit også under da lad sige dem hans osv
  jeg du dig din dit dine vi jer jeres hun ham hende sin sit sine min mine vores den disse hvem hvilken hvilket hvilke hvornår hvorfor hvordan ingen intet ikk ik sådan meget mere mest mange få nogle nogen alt andet andre bare lige nu nok godt god gode lidt hen ud over før siden altid aldrig måske selvfølgelig altså
  hej hejsa hallo kære ven venner tak svar skrev skriver skrevet sender sendt modtager mail email emne ved gør gøre går gik kom kommer kan kunne kunn skulle ville måtte har havde haft bliver blive været får fik tager tog laver lavede gjorde siger sagde tænker tænkte synes syntes vidste tror troede håber håbede
  mandag tirsdag onsdag torsdag fredag lørdag søndag januar februar marts april maj juni juli august september oktober november december
  http https www com dk org net html hilsen mvh vedhæftet vedhæftning skrev på skriver tilbage`
    .split(/\s+/)
    .filter(Boolean),
);

const PHRASES = [
  "kan du huske",
  "husker du",
  "glæder mig til",
  "savner dig",
  "elskede",
  "hygger",
  "hygge",
  "skål",
  "kram",
  "tillykke",
  "god weekend",
  "god jul",
  "godt nytår",
  "vi ses",
  "ses snart",
  "griner",
  "haha",
];

const QUOTE_WORDS =
  /(elsker|glade? for|savner|hygge|hygger|sjov|sjovt|sjove|grin|griner|fedt|skønt|dejligt|vidunderlig|fantastisk|tak|tillykke|kan du huske|husker du|sammen|skål|kram|kærlig|bedste|sjoveste|vild med|glæder mig|verdens bedste|minder|onde)/i;

const FOLLOW_UP =
  /\b(skal (?:flytte|gifte|starte|begynde|rejse|prøve|søge|have|passe)|flytter|gifter|starter|begynder|søger|venter|glæder mig til|drømmer om|planer om|håber|eksamen|nyt job|praktik|bryllup|baby|kæreste|uddannelse|operation|konkurrence|maraton)\b/i;

const GENERIC_IDEAS: { terms: string[]; idea: string }[] = [
  { terms: ["kaffe", "café", "cafe", "kaffemaskine"], idea: "En god kop kaffe eller en tur på en café" },
  { terms: ["skov", "vandre", "vandring", "natur", "sti"], idea: "En tur i skoven eller ud i naturen" },
  { terms: ["øl", "bajer", "bajere", "værtshus", "pub"], idea: "En øl eller en tur på værtshus" },
  { terms: ["mad", "spise", "restaurant", "middag", "brunch", "frokost"], idea: "En middag eller brunch sammen" },
  { terms: ["film", "biograf", "serie", "serier", "binge"], idea: "En tur i biografen eller en filmaften derhjemme" },
  { terms: ["musik", "koncert", "festival", "sang", "playliste"], idea: "En koncert, en festival eller en fælles playliste" },
  { terms: ["bog", "bøger", "læser", "læse"], idea: "En bog, der passer til personens smag" },
  { terms: ["rejse", "ferie", "udlandet"], idea: "En lille rejse eller en oplevelse ude" },
  { terms: ["sport", "fodbold", "håndbold", "løbe", "løb", "træning", "gym", "tennis", "padel"], idea: "En oplevelse eller udstyr til sporten" },
  { terms: ["håndværk", "krea", "male", "tegne", "strikke", "sy"], idea: "Materiale eller en oplevelse inden for håndværk og kreativitet" },
  { terms: ["have", "blomster", "planter", "urter"], idea: "En plante eller noget til haven" },
  { terms: ["spil", "kortspil", "brætspil", "playstation", "xbox", "gaming"], idea: "Et spil I kan spille sammen" },
  { terms: ["hund", "kat", "dyr", "kæledyr"], idea: "En personlig ting til kæledyret" },
];

function cleanForWords(text: string) {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/www\.\S+/g, " ")
    .replace(/\S+@\S+\.\S+/g, " ");
}

function rawWords(text: string): string[] {
  return cleanForWords(text).match(/[a-zæøåäöüéèê]{2,}/g) ?? [];
}

function contentWords(text: string): string[] {
  return rawWords(text).filter((w) => w.length >= 3 && !STOPWORDS.has(w));
}

const shorten = (text: string, max = 220) => {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
};

const quoteOf = (m: SourcedMessage, max = 220): InsightQuote => ({
  at: m.at,
  out: m.out,
  source: m.source,
  text: shorten(m.text, max),
});

function joinDanish(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} og ${items[items.length - 1]}`;
}

function quoteScore(text: string): number {
  if (text.length < 12 || text.length > 220) return 0;
  if (/unsubscribe|afmeld nyhedsbrev/i.test(text)) return 0;
  if (text.replace(/https?:\/\/\S+/g, "").trim().length < 8) return 0;
  const letters = text.replace(/[^a-zæøå]/gi, "");
  if (letters.length < 8) return 0;
  let score = Math.min(text.length, 80) / 40;
  if (QUOTE_WORDS.test(text)) score += 2;
  if (/[?!]/.test(text)) score += 0.5;
  if (/\p{Extended_Pictographic}/u.test(text)) score += 0.7;
  if (/\b(jeg|du|vi|os|dig|mig)\b/i.test(text)) score += 0.4;
  return score;
}

function pickQuotes(messages: SourcedMessage[], limit: number): InsightQuote[] {
  const seen = new Set<string>();
  const scored: { quote: InsightQuote; score: number }[] = [];
  for (const m of messages) {
    const text = m.text.replace(/\s+/g, " ").trim();
    const score = quoteScore(text);
    if (score <= 0) continue;
    const key = text.toLowerCase().replace(/[^a-zæøå0-9]+/g, " ").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    scored.push({ quote: { at: m.at, out: m.out, source: m.source, text }, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || b.quote.at - a.quote.at)
    .slice(0, limit)
    .map((s) => s.quote);
}

function themeInsights(messages: SourcedMessage[], limit: number): ThemeInsight[] {
  const minCount = messages.length >= 8 ? 2 : 1;
  const counts = new Map<string, { count: number; quote: InsightQuote | null }>();
  for (const m of messages) {
    if (!m.text.trim()) continue;
    const words = new Set(contentWords(m.text));
    for (const word of words) {
      const cur = counts.get(word) ?? { count: 0, quote: null };
      cur.count++;
      if (!cur.quote) cur.quote = quoteOf(m, 180);
      counts.set(word, cur);
    }
  }
  return [...counts.entries()]
    .filter(([, v]) => v.count >= minCount)
    .map(([term, v]) => ({ term, count: v.count, quote: v.quote }))
    .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term, "da"))
    .slice(0, limit);
}

function phraseInsights(messages: SourcedMessage[], limit: number): ThemeInsight[] {
  const counts = new Map<string, { count: number; quote: InsightQuote | null }>();
  const add = (term: string, m: SourcedMessage) => {
    if (term.split(" ").every((w) => STOPWORDS.has(w) || w.length < 2)) return;
    const cur = counts.get(term) ?? { count: 0, quote: null };
    cur.count++;
    if (!cur.quote) cur.quote = quoteOf(m, 180);
    counts.set(term, cur);
  };
  for (const m of messages) {
    if (!m.text.trim()) continue;
    const lower = m.text.toLowerCase();
    for (const phrase of PHRASES) if (lower.includes(phrase)) add(phrase, m);
    const words = rawWords(m.text);
    for (let i = 0; i < words.length - 1; i++) {
      const a = words[i];
      const b = words[i + 1];
      if (a.length >= 3 && b.length >= 3 && !STOPWORDS.has(a) && !STOPWORDS.has(b)) add(`${a} ${b}`, m);
    }
  }
  return [...counts.entries()]
    .filter(([, v]) => v.count >= 2)
    .map(([term, v]) => ({ term, count: v.count, quote: v.quote }))
    .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term, "da"))
    .slice(0, limit);
}

function sourceCounts(messages: SourcedMessage[]): CoverageSource[] {
  const counts = new Map<InteractionSource, number>();
  for (const m of messages) counts.set(m.source, (counts.get(m.source) ?? 0) + 1);
  return [...counts.entries()].map(([source, count]) => ({ source, count })).sort((a, b) => b.count - a.count);
}

function missingSources(sources: CoverageSource[]): InteractionSource[] {
  const have = new Set(sources.map((s) => s.source));
  return CONVERSATION_SOURCES.filter((s) => !have.has(s));
}

function yearDraft(year: number, count: number, topSource: InteractionSource | null, themes: ThemeInsight[], highlight: InsightQuote | null) {
  const parts: string[] = [];
  parts.push(
    `${year} skrev vi sammen ${count.toLocaleString("da-DK")} ${count === 1 ? "gang" : "gange"}${
      topSource ? ` – mest ${SOURCE_LABEL[topSource] ?? topSource}` : ""
    }.`,
  );
  if (themes.length) parts.push(`Det gik især på ${joinDanish(themes.slice(0, 3).map((t) => t.term))}.`);
  if (highlight) parts.push(`En sætning, jeg godt kan lide: “${highlight.text}”`);
  parts.push(`Tak for ${year}.`);
  return parts.join(" ");
}

/** Bygger forslag ud fra alle samtaler med én ven (alle kilder lagt sammen) */
export function analyzeConversations(messages: SourcedMessage[], opts: { now?: number } = {}): ConversationAnalysis {
  const now = opts.now ?? Date.now();
  const currentYear = new Date(now).getFullYear();
  const clean = messages
    .filter((m) => Number.isFinite(m.at))
    .map((m) => ({ ...m, text: m.text.replace(/\r\n/g, "\n").trim() }))
    .sort((a, b) => a.at - b.at);

  const byYear = new Map<number, SourcedMessage[]>();
  for (const m of clean) {
    const y = new Date(m.at).getFullYear();
    const list = byYear.get(y) ?? [];
    list.push(m);
    byYear.set(y, list);
  }
  const yearsAsc = [...byYear.keys()].sort((a, b) => a - b);
  const yearsDesc = [...yearsAsc].reverse();

  const themes = themeInsights(clean, 12);
  const phrases = phraseInsights(clean, 8);

  const years: YearInsight[] = yearsDesc.map((year) => {
    const msgs = byYear.get(year) ?? [];
    const sources = sourceCounts(msgs);
    const yearThemes = themeInsights(msgs, 6);
    const quotes = pickQuotes(msgs, 5);
    const highlight = quotes[0] ?? null;
    return {
      year,
      count: msgs.length,
      sent: msgs.filter((m) => m.out).length,
      received: msgs.filter((m) => !m.out).length,
      sources,
      singleSource: sources.length === 1,
      missing: missingSources(sources),
      themes: yearThemes,
      quotes,
      highlight,
      draft: yearDraft(year, msgs.length, sources[0]?.source ?? null, yearThemes, highlight),
    };
  });

  const coverage: CoverageYear[] = yearsDesc.map((year) => {
    const msgs = byYear.get(year) ?? [];
    const sources = sourceCounts(msgs);
    return {
      year,
      total: msgs.length,
      sources,
      missing: missingSources(sources),
      singleSource: sources.length === 1,
    };
  });

  const first = clean[0];
  const last = clean[clean.length - 1];
  const allSources = sourceCounts(clean);
  const topSource = allSources[0]?.source ?? null;
  const firstYear = first ? new Date(first.at).getFullYear() : null;
  const lastYear = last ? new Date(last.at).getFullYear() : null;

  let summary = "Ingen beskeder i arkivet endnu.";
  if (first && last && firstYear !== null && lastYear !== null) {
    const span = firstYear === lastYear ? `i ${firstYear}` : `i ${lastYear - firstYear + 1} år, fra ${firstYear} til ${lastYear}`;
    const top = allSources[0];
    summary =
      `I har skrevet sammen ${span}. Arkivet har ${clean.length.toLocaleString("da-DK")} beskeder` +
      (top ? ` – flest ${SOURCE_LABEL[top.source] ?? top.source} (${top.count.toLocaleString("da-DK")})` : "") +
      "." +
      (themes.length ? ` Gennemgående emner: ${joinDanish(themes.slice(0, 5).map((t) => t.term))}.` : "");
  }

  const overview: Overview = {
    total: clean.length,
    sent: clean.filter((m) => m.out).length,
    received: clean.filter((m) => !m.out).length,
    firstAt: first?.at ?? null,
    lastAt: last?.at ?? null,
    firstYear,
    lastYear,
    topSource,
    summary,
    themes: themes.slice(0, 6),
    quotes: pickQuotes(clean, 4),
  };

  // Perioder: sammenhængende år med beskeder. Et hul på mere end to år deler perioden.
  const periods: PeriodSuggestion[] = [];
  if (yearsAsc.length) {
    const clusters: number[][] = [];
    let current: number[] = [];
    for (const year of yearsAsc) {
      if (current.length && year - current[current.length - 1] > 2) {
        clusters.push(current);
        current = [];
      }
      current.push(year);
    }
    if (current.length) clusters.push(current);
    for (const cluster of clusters) {
      const fromYear = cluster[0];
      const toYear = cluster[cluster.length - 1];
      const msgs = cluster.flatMap((y) => byYear.get(y) ?? []);
      const count = msgs.length;
      const activeYears = cluster.length;
      const avg = count / activeYears;
      const intensity = avg >= 500 ? 5 : avg >= 150 ? 4 : avg >= 40 ? 3 : avg >= 8 ? 2 : 1;
      const fromAge = Math.max(0, fromYear - BIRTH.year);
      const ongoing = toYear >= currentYear;
      const toAge = ongoing ? null : Math.max(fromAge, toYear - BIRTH.year);
      const top = sourceCounts(msgs)[0];
      periods.push({
        fromAge,
        toAge,
        intensity,
        label: `Fra samtalerne (${fromYear}${toYear !== fromYear ? `–${toYear}` : ""})`,
        fromYear,
        toYear,
        count,
        reason:
          `${count.toLocaleString("da-DK")} beskeder fordelt på ${activeYears} ${activeYears === 1 ? "år" : "år"}` +
          (top ? ` – flest ${SOURCE_LABEL[top.source] ?? top.source}.` : "."),
      });
    }
  }

  // Øjeblikke: første og sidste samtale samt det travleste år.
  const moments: MomentSuggestion[] = [];
  if (first && last) {
    const firstText = clean.find((m) => m.text.trim());
    moments.push({
      date: new Date(first.at).toISOString().slice(0, 10),
      kind: "samtale",
      source: first.source,
      title: "Første samtale i arkivet",
      body: firstText ? `“${shorten(firstText.text, 200)}”` : "Den første besked i det uploadede arkiv.",
    });
    const busiest = [...years].sort((a, b) => b.count - a.count || b.year - a.year)[0];
    if (busiest) {
      const msgs = byYear.get(busiest.year) ?? [];
      const busiestSources = sourceCounts(msgs);
      const busiestThemes = themeInsights(msgs, 3);
      moments.push({
        date: String(busiest.year),
        kind: "beskeder",
        source: busiestSources[0]?.source ?? "sms",
        title: "Det år vi skrev mest sammen",
        body:
          `${busiest.count.toLocaleString("da-DK")} beskeder i ${busiest.year}.` +
          (busiestThemes.length ? ` Mest om: ${joinDanish(busiestThemes.map((t) => t.term))}.` : ""),
      });
    }
    if (first.at !== last.at) {
      const lastText = [...clean].reverse().find((m) => m.text.trim());
      moments.push({
        date: new Date(last.at).toISOString().slice(0, 10),
        kind: "samtale",
        source: last.source,
        title: "Seneste samtale i arkivet",
        body: lastText ? `“${shorten(lastText.text, 200)}”` : "Den seneste besked i det uploadede arkiv.",
      });
    }
  }

  // Opfølgning: emner fra 2–18 måneder siden, som fortjener et spørgsmål i næste hilsen.
  const followUps: FollowUpSuggestion[] = [];
  const seenFollow = new Set<string>();
  for (const m of [...clean].sort((a, b) => b.at - a.at)) {
    const age = now - m.at;
    if (age < 60 * DAY || age > 550 * DAY) continue;
    if (!m.text.trim() || !FOLLOW_UP.test(m.text)) continue;
    const key = m.text.toLowerCase().replace(/[^a-zæøå0-9]+/g, " ").trim();
    if (!key || seenFollow.has(key)) continue;
    seenFollow.add(key);
    const d = new Date(m.at);
    const month = d.toLocaleDateString("da-DK", { month: "long", year: "numeric" });
    followUps.push({
      at: m.at,
      text: shorten(m.text, 200),
      suggestion: `Spørg ind til det, I skrev om i ${month}.`,
    });
    if (followUps.length >= 3) break;
  }

  return { overview, years, themes, phrases, periods, moments, coverage, followUps };
}

const matchesTerm = (word: string, term: string) => {
  if (word === term) return true;
  if (Math.min(word.length, term.length) < 3) return false;
  return word.startsWith(term) || term.startsWith(word);
};

/** Matcher samtalernes temaer mod butikkens produkter og giver et citat som begrundelse */
export function suggestGifts(themes: ThemeInsight[], products: GiftProduct[]): GiftSuggestion[] {
  const out: { product: GiftProduct; matched: string[]; quote: InsightQuote | null; score: number }[] = [];
  for (const product of products) {
    const text = [product.name, product.tagline, product.summary, product.description, ...(product.goodFor ?? [])].join(" ");
    const productWords = new Set(contentWords(text));
    const matchedThemes = themes.filter((t) =>
      [...productWords].some((w) => matchesTerm(w, t.term) || matchesTerm(t.term, w)),
    );
    if (!matchedThemes.length) continue;
    const score = matchedThemes.reduce((n, t) => n + t.count, 0);
    out.push({
      product,
      matched: matchedThemes.slice(0, 4).map((t) => t.term),
      quote: matchedThemes.find((t) => t.quote)?.quote ?? null,
      score,
    });
  }
  return out
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ product, matched, quote }) => ({ product, matched, quote }));
}

const GENERIC_GIFT_PRODUCTS = GENERIC_IDEAS.map((idea) => ({
  terms: idea.terms,
  idea: idea.idea,
}));

/** Gaveidéer ud fra temaer, når intet bestemt produkt matcher direkte */
export function genericGiftIdeas(themes: ThemeInsight[]): GenericGiftIdea[] {
  const out: { idea: string; matched: string; quote: InsightQuote | null; score: number }[] = [];
  const seen = new Set<string>();
  for (const candidate of GENERIC_GIFT_PRODUCTS) {
    if (seen.has(candidate.idea)) continue;
    const matched = themes.find((t) => candidate.terms.some((term) => matchesTerm(t.term, term) || matchesTerm(term, t.term)));
    if (!matched) continue;
    seen.add(candidate.idea);
    out.push({ idea: candidate.idea, matched: matched.term, quote: matched.quote, score: matched.count });
  }
  return out
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ idea, matched, quote }) => ({ idea, matched, quote }));
}

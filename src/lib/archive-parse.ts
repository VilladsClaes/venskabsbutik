import Papa from "papaparse";
import type { InteractionSource } from "@/db/schema";
import type { ImportContact } from "./contact-import";

/**
 * Læser arkiver i browseren og laver en kort oversigt pr. person – plus selve beskedteksterne,
 * som gemmes krypteret i databasen (archive_conversations).
 */

export type ArchiveKind = "sms" | "calls" | "email" | "facebook";

/** Én besked, som den gemmes i samtalen med en person */
export type StoredMessage = { at: number; out: boolean; text: string };

/** Beskeder gemmes højst med så mange tegn – resten klippes væk */
export const MAX_MESSAGE_CHARS = 4000;

export type RawMessage = {
  /** Modpartens navn, hvis arkivet kender det */
  name: string;
  email?: string;
  phone?: string;
  /** Unik nøgle til at gruppere personen: e-mail, telefon eller navn */
  handle: string;
  at: Date;
  outbound: boolean;
  /** Beskedteksten, hvis arkivet har den (opkald har ingen) */
  text?: string;
};

export type PersonSummary = {
  name: string;
  email: string;
  phone: string;
  handle: string;
  messageCount: number;
  sentCount: number;
  receivedCount: number;
  firstAt: string;
  lastAt: string;
  years: Record<string, number>;
  /** Beskederne i tidsorden – tom for opkald */
  messages: StoredMessage[];
};

/** Facebook skriver nogle gange danske tegn dobbelt-kodet (fx "gÃ¸re"). Ret det tilbage. */
function fixMojibake(value: string): string {
  if (!value || !/[ÃÂ][\u0080-\u00bf]|â€/.test(value)) return value;
  for (const ch of value) if (ch.charCodeAt(0) > 0xff) return value;
  try {
    const bytes = Uint8Array.from(value, (ch) => ch.charCodeAt(0) & 0xff);
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return value;
  }
}

const cleanText = (value: string) => value.replace(/\r\n/g, "\n").trim().slice(0, MAX_MESSAGE_CHARS);

/** Læser de gemte beskeder (JSON-teksten fra archive_conversations.messages) */
export function parseStoredMessages(json: string): StoredMessage[] {
  if (!json) return [];
  try {
    const data: unknown = JSON.parse(json);
    if (!Array.isArray(data)) return [];
    return data.flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [];
      const { at, out, text } = entry as { at?: unknown; out?: unknown; text?: unknown };
      return typeof at === "number" && typeof out === "boolean" && typeof text === "string"
        ? [{ at, out, text }]
        : [];
    });
  } catch {
    return [];
  }
}

export const ARCHIVE_SOURCE: Record<ArchiveKind, InteractionSource> = {
  sms: "sms",
  calls: "opkald",
  email: "email",
  facebook: "sociale_medier",
};

export const ARCHIVE_LABEL: Record<ArchiveKind, string> = {
  sms: "SMS",
  calls: "Opkald",
  email: "E-mail",
  facebook: "Facebook",
};

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Tæller beskeder op pr. person løbende, så store arkiver ikke skal ligge i hukommelsen på én gang */
export function createSummarizer() {
  type Acc = PersonSummary & { first: number; last: number };
  const map = new Map<string, Acc>();
  let count = 0;
  return {
    get messageCount() {
      return count;
    },
    add(m: RawMessage) {
      const handle = m.handle.trim().toLowerCase();
      const t = m.at.getTime();
      if (!handle || !Number.isFinite(t)) return;
      count++;
      let p = map.get(handle);
      if (!p) {
        p = {
          name: "",
          email: "",
          phone: "",
          handle,
          messageCount: 0,
          sentCount: 0,
          receivedCount: 0,
          firstAt: "",
          lastAt: "",
          years: {},
          messages: [],
          first: t,
          last: t,
        };
        map.set(handle, p);
      }
      p.messageCount++;
      if (m.outbound) p.sentCount++;
      else p.receivedCount++;
      if (!p.name && m.name) p.name = m.name;
      if (!p.email && m.email) p.email = m.email;
      if (!p.phone && m.phone) p.phone = m.phone;
      p.messages.push({ at: t, out: m.outbound, text: cleanText(m.text ?? "") });
      p.first = Math.min(p.first, t);
      p.last = Math.max(p.last, t);
      const year = String(m.at.getFullYear());
      p.years[year] = (p.years[year] ?? 0) + 1;
    },
    result(): PersonSummary[] {
      return [...map.values()]
        .map(({ first, last, ...p }) => ({
          ...p,
          name: p.name || p.email || p.phone || p.handle,
          firstAt: isoDate(new Date(first)),
          lastAt: isoDate(new Date(last)),
          messages: [...p.messages].sort((a, b) => a.at - b.at),
        }))
        .sort((a, b) => b.messageCount - a.messageCount);
    },
  };
}

/** Grupperer beskeder pr. person og tæller dem op pr. år */
export function summarizeMessages(messages: RawMessage[]): PersonSummary[] {
  const summarizer = createSummarizer();
  for (const m of messages) summarizer.add(m);
  return summarizer.result();
}

const decodeEntities = (value: string) =>
  value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");

function parseAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? "");
  return attrs;
}

/** Samme danske nummer skrives både 12345678, +4512345678 og 004512345678 – de skal tælle som én person */
function phoneHandle(address: string): string {
  let digits = address.replace(/[^\d+]/g, "");
  if (!digits) return address.toLowerCase();
  if (digits.startsWith("00")) digits = `+${digits.slice(2)}`;
  if (/^\d{8}$/.test(digits)) digits = `+45${digits}`;
  return digits;
}

function smsMessage(attrs: Record<string, string>): RawMessage | null {
  const address = attrs.address?.trim();
  // Gruppe-MMS har flere modtagere adskilt af ~ – de tælles ikke som én vens samtale
  if (!address || address.includes("~")) return null;
  // Lange adresser er interne chat-id'er (fx RCS), ikke telefonnumre
  if (address.length > 40) return null;
  const at = new Date(Number(attrs.date));
  if (Number.isNaN(at.getTime())) return null;
  const name = attrs.contact_name?.trim() ?? "";
  return {
    name: name === "(Unknown)" ? "" : name,
    email: "",
    phone: address,
    handle: phoneHandle(address),
    at,
    // <sms> bruger type="2" for sendt, <mms> bruger msg_box="2"
    outbound: attrs.type === "2" || attrs.msg_box === "2",
    text: attrs.body ?? "",
  };
}

/** Finder slutningen på et tag og springer over ">" inde i citerede attributter */
function tagEnd(text: string, from: number): number {
  let quote = "";
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === ">") return i;
  }
  return -1;
}

/** Læser bestemte selvlukkende tags fra en XML-fil i bidder og springer alt andet over uden at gemme det */
function createXmlTagParser(tags: string[], toMessage: (attrs: Record<string, string>) => RawMessage | null) {
  let carry = "";
  const start = new RegExp(`<(?:${tags.join("|")})[\\s/>]`, "gi");
  const keep = Math.max(...tags.map((t) => t.length)) + 1;
  return {
    push(chunk: string): RawMessage[] {
      const text = carry + chunk;
      const out: RawMessage[] = [];
      let pos = 0;
      for (;;) {
        start.lastIndex = pos;
        const m = start.exec(text);
        if (!m) {
          // Behold en lille hale, hvis fx "<sms" er delt mellem to bidder
          carry = text.slice(Math.max(pos, text.length - keep));
          break;
        }
        const nameEnd = m.index + m[0].length - 1;
        const end = tagEnd(text, nameEnd);
        if (end < 0) {
          carry = text.slice(m.index);
          break;
        }
        const message = toMessage(parseAttributes(text.slice(nameEnd, end).replace(/\/$/, "")));
        if (message) out.push(message);
        pos = end + 1;
      }
      return out;
    },
  };
}

/**
 * Læser SMS Backup & Restore-XML i bidder. MMS-vedhæftninger (billeder i base64) springes over uden at blive
 * gemt, så selv flere GB store backups kan læses.
 */
export function createSmsXmlParser() {
  return createXmlTagParser(["sms", "mms"], smsMessage);
}

/** Kun gennemførte opkald tæller: indgående (1) eller udgående (2) med en varighed over 0 sekunder */
function callMessage(attrs: Record<string, string>): RawMessage | null {
  if (attrs.type !== "1" && attrs.type !== "2") return null;
  if (!(Number(attrs.duration) > 0)) return null;
  return smsMessage({ address: attrs.number ?? "", date: attrs.date, contact_name: attrs.contact_name ?? "", type: attrs.type });
}

/** Opkaldsloggen fra SMS Backup & Restore (calls-….xml) */
export function createCallXmlParser() {
  return createXmlTagParser(["call"], callMessage);
}

export function parseCallXml(text: string): RawMessage[] {
  return createCallXmlParser().push(text);
}

const DANISH_MONTHS = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

/** "5. dec. 2026 22.22.11" (dansk eksport) – også med kolon i klokkeslættet */
function parseDanishDateTime(value: string): Date | null {
  const m = /^(\d{1,2})\.\s*([a-zæø]+)\.?\s+(\d{4})(?:,?\s+(\d{1,2})[.:](\d{2})(?:[.:](\d{2}))?)?$/i.exec(value.trim());
  if (!m) return null;
  const month = DANISH_MONTHS.indexOf(m[2].slice(0, 3).toLowerCase().replace("may", "maj").replace("oct", "okt"));
  if (month < 0) return null;
  const at = new Date(Number(m[3]), month, Number(m[1]), Number(m[4] ?? 0), Number(m[5] ?? 0), Number(m[6] ?? 0));
  return Number.isNaN(at.getTime()) ? null : at;
}

/** "98 sekunder", "1 minut 5 sekunder", "1 time 2 minutter" → sekunder */
function parseDurationSeconds(value: string): number {
  let total = 0;
  const re = /(\d+)\s*(t|min|s)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(value))) {
    const unit = m[2].toLowerCase();
    total += Number(m[1]) * (unit === "t" ? 3600 : unit === "min" ? 60 : 1);
  }
  if (!total && /^\d+$/.test(value.trim())) total = Number(value.trim());
  return total;
}

/** Opkaldsliste som CSV fra SMS Backup & Restores visning: Type, Dato, Navn / Nummer, Varighed */
export function isCallCsv(head: string): boolean {
  const first = head.replace(/^\uFEFF/, "").split("\n", 1)[0].trim().toLowerCase();
  return first.includes("type") && first.includes("varighed") && first.includes("nummer");
}

export function parseCallCsv(text: string): RawMessage[] {
  const { data } = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { skipEmptyLines: true });
  const [header, ...rows] = data;
  if (!header) return [];
  const col = (name: string) => header.findIndex((h) => h.trim().toLowerCase().startsWith(name));
  const [iType, iDate, iWho, iDuration] = [col("type"), col("dato"), col("navn"), col("varighed")];
  if ([iType, iDate, iWho, iDuration].some((i) => i < 0)) return [];
  const out: RawMessage[] = [];
  for (const row of rows) {
    const type = (row[iType] ?? "").trim().toLowerCase();
    const direction = type.startsWith("indg") ? "1" : type.startsWith("udg") ? "2" : "";
    const at = parseDanishDateTime(row[iDate] ?? "");
    if (!direction || !at || parseDurationSeconds(row[iDuration] ?? "") <= 0) continue;
    const who = (row[iWho] ?? "").trim();
    const m = /^(.*?)\s*\(([^()]+)\)$/.exec(who);
    const message = smsMessage({
      address: m ? m[2] : who,
      contact_name: m ? m[1] : "",
      date: String(at.getTime()),
      type: direction,
    });
    if (message) out.push(message);
  }
  return out;
}

/** Har personen et rigtigt navn fra telefonbogen – eller kun et nummer? */
export function hasContactName(p: Pick<PersonSummary, "name" | "phone">): boolean {
  const name = p.name.trim();
  return name !== "" && name !== p.phone && !/^[+\d\s()-]+$/.test(name);
}

/** SMS- og opkaldsbackups er begge XML – rodelementet afgør, hvilken det er */
export function detectXmlKind(head: string): "sms" | "calls" | null {
  if (/<calls[\s>]/i.test(head)) return "calls";
  if (/<smses[\s>]/i.test(head)) return "sms";
  return null;
}

/** SMS Backup & Restore (Android) eksporterer XML med <sms> og <mms> */
export function parseSmsXml(text: string): RawMessage[] {
  return createSmsXmlParser().push(text);
}

type MailAddress = { name: string; email: string };

export function parseAddresses(value: string): MailAddress[] {
  const out: MailAddress[] = [];
  const re = /([^,<]*?)\s*<([^<>\s]+@[^<>\s]+)>|([^\s,<>]+@[^\s,<>]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(value))) {
    const email = (m[2] ?? m[3] ?? "").trim().toLowerCase();
    if (!email) continue;
    const name = (m[1] ?? "").replace(/^["']|["']$/g, "").trim();
    out.push({ name, email });
  }
  return out;
}

function parseHeaders(block: string): Map<string, string> {
  const end = block.search(/\r?\n\r?\n/);
  const head = end >= 0 ? block.slice(0, end) : block;
  const headers = new Map<string, string>();
  let current = "";
  for (const line of head.split(/\r?\n/)) {
    if (/^[ \t]/.test(line) && current) {
      headers.set(current, `${headers.get(current) ?? ""} ${line.trim()}`);
      continue;
    }
    const m = /^([\w-]+):\s*(.*)$/.exec(line);
    if (m) {
      current = m[1].toLowerCase();
      headers.set(current, m[2].trim());
    }
  }
  return headers;
}

function decodeQuotedPrintable(value: string): string {
  const latin1 = value
    .replace(/=\r?\n/g, "")
    .replace(/=([\da-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  return fixMojibake(latin1);
}

/** Henter brødteksten fra en mail – kun tekst, ikke vedhæftninger */
function mailText(block: string, headers: Map<string, string>): string {
  const end = block.search(/\r?\n\r?\n/);
  if (end < 0) return "";
  let body = block.slice(end).replace(/^\r?\n\r?\n/, "");
  const encoding = (headers.get("content-transfer-encoding") ?? "").toLowerCase();
  if (encoding.includes("base64")) return "";
  if (encoding.includes("quoted-printable")) body = decodeQuotedPrintable(body);
  if ((headers.get("content-type") ?? "").toLowerCase().includes("text/html")) {
    body = body
      .replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&") 
      .replace(/[ \t]+/g, " ");
  }
  return cleanText(fixMojibake(body));
}

/** Deler en mbox-fil (fx Google Takeout) i mails og udleder hvem der er "mig" */
export function parseMbox(text: string, ownerEmails: string[] = []): RawMessage[] {
  const starts: number[] = [];
  const re = /^From .*\r?\n/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) starts.push(m.index + m[0].length);
  if (starts.length === 0) return [];

  const blocks = starts.map((start, i) => text.slice(start, starts[i + 1] ?? text.length));
  const parsed = blocks.map((block) => {
    const headers = parseHeaders(block);
    return {
      from: parseAddresses(headers.get("from") ?? ""),
      to: [...parseAddresses(headers.get("to") ?? ""), ...parseAddresses(headers.get("cc") ?? "")],
      date: new Date(headers.get("date") ?? ""),
      text: mailText(block, headers),
    };
  });

  const owner = new Set(ownerEmails.map((e) => e.trim().toLowerCase()).filter(Boolean));
  if (owner.size === 0) {
    const counts = new Map<string, number>();
    for (const mail of parsed) for (const a of mail.from) counts.set(a.email, (counts.get(a.email) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top) owner.add(top[0]);
  }

  const out: RawMessage[] = [];
  for (const mail of parsed) {
    if (Number.isNaN(mail.date.getTime()) || mail.from.length === 0) continue;
    const sender = mail.from[0];
    const outbound = owner.has(sender.email);
    const counterparts = outbound ? mail.to.filter((a) => !owner.has(a.email)) : mail.from.filter((a) => !owner.has(a.email));
    for (const person of counterparts) {
      out.push({
        name: person.name,
        email: person.email,
        handle: person.email,
        at: mail.date,
        outbound,
        text: mail.text,
      });
    }
  }
  return out;
}

/** Facebook-eksport: friends_and_followers/friends.json (både gammelt og nyt format) */
export function parseFacebookFriends(text: string): ImportContact[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Filen er ikke en gyldig Facebook-eksport (JSON).");
  }
  const entries: unknown[] = [];
  const collect = (value: unknown) => {
    if (Array.isArray(value)) entries.push(...value);
  };
  collect(data);
  if (data && typeof data === "object") {
    for (const key of ["friends_v2", "friends", "friends_and_followers"]) collect((data as Record<string, unknown>)[key]);
  }
  const seen = new Set<string>();
  const contacts: ImportContact[] = [];
  for (const entry of entries) {
    const raw = typeof entry === "string" ? entry : (entry as { name?: unknown })?.name;
    if (typeof raw !== "string") continue;
    const name = raw.trim().replace(/\s+/g, " ").slice(0, 120);
    if (!name) continue;
    const key = name.toLocaleLowerCase("da-DK");
    if (seen.has(key)) continue;
    seen.add(key);
    contacts.push({ name, email: "", phone: "" });
  }
  return contacts;
}

type FacebookThread = {
  participants?: { name?: string }[];
  messages?: { sender_name?: string; timestamp_ms?: number; content?: string }[];
  title?: string;
};

/** Facebook-eksport: messages/inbox/<tråd>/message_1.json (én fil pr. tråd) */
export function parseFacebookThreads(texts: string[]): RawMessage[] {
  const out: RawMessage[] = [];
  for (const text of texts) {
    let data: FacebookThread;
    try {
      data = JSON.parse(text) as FacebookThread;
    } catch {
      throw new Error("Filen er ikke en gyldig Facebook-beskedfil (JSON).");
    }
    const names = (data.participants ?? [])
      .map((p) => (p?.name ?? "").trim())
      .filter((n) => n.length > 0);
    if (names.length < 2 || !Array.isArray(data.messages)) continue;
    const title = (data.title ?? "").trim();
    // I en 1:1-tråd er titlen den anden person – så ved vi, hvem "jeg" er
    const owner = names.find((n) => n !== title) ?? names[0];
    for (const message of data.messages) {
      const at = new Date(Number(message.timestamp_ms));
      const sender = (message.sender_name ?? "").trim();
      if (!sender || Number.isNaN(at.getTime())) continue;
      // Skriver jeg, tælles alle de andre; skriver de, tælles afsenderen
      const counterparts = sender === owner ? names.filter((n) => n !== sender) : [sender];
      for (const other of counterparts) {
        out.push({
          name: other,
          email: "",
          phone: "",
          handle: other.toLocaleLowerCase("da-DK"),
          at,
          outbound: sender === owner,
          text: typeof message.content === "string" ? fixMojibake(message.content) : "",
        });
      }
    }
  }
  return out;
}

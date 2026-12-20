import { eq, sql } from "drizzle-orm";
import type { db as appDb } from "@/db";
import * as s from "@/db/schema";
import type { ArchiveKind, PersonSummary } from "./archive-parse";
import { ARCHIVE_SOURCE, hasContactName } from "./archive-parse";

type Db = typeof appDb;

const emailKey = (v: string) => v.trim().toLowerCase();
const phoneKey = (v: string) => {
  const digits = v.replace(/\D/g, "");
  // Danske numre gemmes både med og uden 45 foran – sammenlign på de sidste 8 cifre
  if (digits.length === 10 && digits.startsWith("45")) return digits.slice(2);
  return digits.length >= 5 ? digits : "";
};
const nameKey = (v: string) => v.trim().replace(/\s+/g, " ").toLocaleLowerCase("da-DK");

/** SQLite og Turso tager ikke tusindvis af rækker i ét kald – databasen skrives derfor i små bidder */
const DB_CHUNK = 200;

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Lægger arkivets tal ind i interaktions-arkivet med få kald til databasen (databasen ligger på nettet, så
 * hundredvis af små kald efter hinanden tager for lang tid). Samme år overskrives kun, hvis tallet er højere.
 * Kan køres igen uden skade: nye venner fra en afbrudt import genkendes på nummer eller navn.
 * Sendes samme import i flere bidder, gives `importId` med fra første bid, så filen kun står én gang i listen.
 */
export async function saveArchiveSummary(
  db: Db,
  input: { kind: ArchiveKind; fileName: string; people: PersonSummary[]; importId?: number },
) {
  const { kind, fileName, people } = input;
  const source = ARCHIVE_SOURCE[kind];

  const [existing, known] = await Promise.all([
    db.select({ id: s.customers.id, name: s.customers.name, email: s.customers.email, phone: s.customers.phone }).from(s.customers),
    db.select().from(s.interactionStats).where(eq(s.interactionStats.source, source)),
  ]);
  const byEmail = new Map<string, number>();
  const byPhone = new Map<string, number>();
  const byName = new Map<string, number>();
  for (const c of existing) {
    if (c.email) byEmail.set(emailKey(c.email), c.id);
    const phone = phoneKey(c.phone ?? "");
    if (phone) byPhone.set(phone, c.id);
    byName.set(nameKey(c.name), c.id);
  }
  const find = (p: PersonSummary) =>
    (p.email ? byEmail.get(emailKey(p.email)) : undefined) ??
    (phoneKey(p.phone) ? byPhone.get(phoneKey(p.phone)) : undefined) ??
    byName.get(nameKey(p.name));

  const targets: { person: PersonSummary; customerId: number }[] = [];
  const toCreate: PersonSummary[] = [];
  let skipped = 0;
  for (const person of people) {
    const id = find(person);
    if (id) targets.push({ person, customerId: id });
    // Et nummer uden navn bliver ikke til en ny ven – det er oftest firmaer, koder og forkerte numre
    else if (hasContactName(person)) toCreate.push(person);
    else skipped++;
  }
  const matched = targets.length;

  for (const part of chunk(toCreate, DB_CHUNK)) {
    const inserted = await db
      .insert(s.customers)
      .values(
        part.map((p) => ({
          name: p.name,
          email: p.email || null,
          phone: p.phone || null,
          origin: "arkiv" as const,
          allowMention: false,
        })),
      )
      .returning({ id: s.customers.id });
    inserted.forEach((row, i) => targets.push({ person: part[i], customerId: row.id }));
  }

  const statKey = (customerId: number, handle: string) => `${customerId}|${handle.toLowerCase()}`;
  const statByKey = new Map(known.map((stat) => [statKey(stat.customerId, stat.handle), stat]));

  let messageCount = 0;
  type StatUpdate = { id: number; years: Record<string, number>; firstAt: string; lastAt: string };
  const updates: StatUpdate[] = [];
  const inserts: (typeof s.interactionStats.$inferInsert)[] = [];
  for (const { person, customerId } of targets) {
    messageCount += Object.values(person.years).reduce((n, v) => n + v, 0);
    const current = statByKey.get(statKey(customerId, person.handle));
    const years: Record<string, number> = { ...(current?.years ?? {}) };
    for (const [year, count] of Object.entries(person.years)) years[year] = Math.max(years[year] ?? 0, count);
    const firstAt = current && current.firstAt < person.firstAt ? current.firstAt : person.firstAt;
    const lastAt = current && current.lastAt > person.lastAt ? current.lastAt : person.lastAt;
    if (current) {
      updates.push({ id: current.id, years, firstAt, lastAt });
    } else {
      inserts.push({ customerId, source, handle: person.handle.toLowerCase(), firstAt, lastAt, years });
    }
  }

  for (const part of chunk(inserts, DB_CHUNK)) {
    await db.insert(s.interactionStats).values(part);
  }
  const updateStat = (u: StatUpdate) =>
    db.update(s.interactionStats).set({ years: u.years, firstAt: u.firstAt, lastAt: u.lastAt }).where(eq(s.interactionStats.id, u.id));
  for (const part of chunk(updates, DB_CHUNK)) {
    const [first, ...rest] = part;
    await db.batch([updateStat(first), ...rest.map(updateStat)]);
  }

  let importId = input.importId;
  if (importId === undefined) {
    const [createdImport] = await db
      .insert(s.archiveImports)
      .values({ kind, fileName: fileName.slice(0, 200), personCount: targets.length, messageCount })
      .returning({ id: s.archiveImports.id });
    importId = createdImport.id;
  } else {
    await db
      .update(s.archiveImports)
      .set({
        personCount: sql`${s.archiveImports.personCount} + ${targets.length}`,
        messageCount: sql`${s.archiveImports.messageCount} + ${messageCount}`,
      })
      .where(eq(s.archiveImports.id, importId));
  }

  return { created: toCreate.length, matched, skipped, messageCount, personCount: targets.length, importId };
}

"use server";

import { revalidatePath } from "next/cache";
import { inArray } from "drizzle-orm";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { ARCHIVE_KINDS } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { ARCHIVE_SOURCE, type PersonSummary } from "@/lib/archive-parse";

const summarySchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    email: z.union([z.literal(""), z.email().max(254)]),
    phone: z.string().trim().max(40),
    handle: z.string().trim().min(1).max(254),
    messageCount: z.number().int().min(1).max(10_000_000),
    sentCount: z.number().int().min(0).max(10_000_000),
    receivedCount: z.number().int().min(0).max(10_000_000),
    firstAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    lastAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    years: z.record(z.string().regex(/^\d{4}$/), z.number().int().min(0).max(10_000_000)),
  })
  .strict();

const uploadSchema = z
  .object({
    kind: z.enum(ARCHIVE_KINDS),
    fileName: z.string().trim().min(1).max(200),
    people: z.array(summarySchema).min(1).max(1000),
  })
  .strict();

const emailKey = (v: string) => v.trim().toLowerCase();
const phoneKey = (v: string) => {
  const digits = v.replace(/\D/g, "");
  return digits.length >= 5 ? digits : "";
};
const nameKey = (v: string) => v.trim().replace(/\s+/g, " ").toLocaleLowerCase("da-DK");

/** Lægger arkivets tal ind i interaktions-arkivet. Samme år overskrives kun, hvis tallet er højere. */
export async function importArchive(input: unknown) {
  await requireAdmin();
  const parsed = uploadSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Arkivet kunne ikke læses. Prøv at uploade filen igen." };
  const { kind, fileName, people } = parsed.data;
  const source = ARCHIVE_SOURCE[kind];

  try {
    const result = await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: s.customers.id, name: s.customers.name, email: s.customers.email, phone: s.customers.phone })
        .from(s.customers);
      const byEmail = new Map<string, number>();
      const byPhone = new Map<string, number>();
      const byName = new Map<string, number>();
      for (const c of existing) {
        if (c.email) byEmail.set(emailKey(c.email), c.id);
        const phone = phoneKey(c.phone ?? "");
        if (phone) byPhone.set(phone, c.id);
        byName.set(nameKey(c.name), c.id);
      }

      let matched = 0;
      let created = 0;
      const targets: { person: PersonSummary; customerId: number }[] = [];
      const toCreate: PersonSummary[] = [];
      for (const person of people) {
        const id =
          (person.email ? byEmail.get(emailKey(person.email)) : undefined) ??
          (phoneKey(person.phone) ? byPhone.get(phoneKey(person.phone)) : undefined) ??
          byName.get(nameKey(person.name));
        if (id) {
          matched++;
          targets.push({ person, customerId: id });
        } else {
          toCreate.push(person);
        }
      }

      if (toCreate.length) {
        const inserted = await tx
          .insert(s.customers)
          .values(
            toCreate.map((p) => ({
              name: p.name,
              email: p.email || null,
              phone: p.phone || null,
              origin: "arkiv" as const,
              allowMention: false,
            })),
          )
          .returning({ id: s.customers.id });
        created = inserted.length;
        inserted.forEach((row, i) => {
          const person = toCreate[i];
          targets.push({ person, customerId: row.id });
          if (person.email) byEmail.set(emailKey(person.email), row.id);
          if (phoneKey(person.phone)) byPhone.set(phoneKey(person.phone), row.id);
          byName.set(nameKey(person.name), row.id);
        });
      }

      const customerIds = [...new Set(targets.map((t) => t.customerId))];
      const known = customerIds.length
        ? await tx
            .select()
            .from(s.interactionStats)
            .where(inArray(s.interactionStats.customerId, customerIds))
        : [];
      const statKey = (customerId: number, handle: string) => `${customerId}|${source}|${handle.toLowerCase()}`;
      const statByKey = new Map<string, (typeof known)[number]>();
      for (const stat of known) statByKey.set(statKey(stat.customerId, stat.handle), stat);

      let messageCount = 0;
      for (const { person, customerId } of targets) {
        const total = Object.values(person.years).reduce((n, v) => n + v, 0);
        messageCount += total;
        const key = statKey(customerId, person.handle);
        const current = statByKey.get(key);
        const years: Record<string, number> = { ...(current?.years ?? {}) };
        for (const [year, count] of Object.entries(person.years)) {
          years[year] = Math.max(years[year] ?? 0, count);
        }
        const firstAt = current ? (current.firstAt < person.firstAt ? current.firstAt : person.firstAt) : person.firstAt;
        const lastAt = current ? (current.lastAt > person.lastAt ? current.lastAt : person.lastAt) : person.lastAt;
        if (current) {
          await tx.update(s.interactionStats).set({ years, firstAt, lastAt }).where(inArray(s.interactionStats.id, [current.id]));
        } else {
          const row = { customerId, source, handle: person.handle.toLowerCase(), firstAt, lastAt, years };
          const [inserted] = await tx.insert(s.interactionStats).values(row).returning();
          statByKey.set(key, inserted);
        }
      }

      await tx.insert(s.archiveImports).values({
        kind,
        fileName: fileName.slice(0, 200),
        personCount: targets.length,
        messageCount,
      });
      return { created, matched, messageCount, personCount: targets.length };
    });

    revalidatePath("/admin/kunder/arkiv");
    revalidatePath("/admin/kunder");
    return { ok: true as const, ...result };
  } catch (e) {
    console.error("Arkiv-import fejlede", e);
    return { ok: false as const, error: "Importen mislykkedes. Kontrollér arkivet, og prøv igen." };
  }
}

/** Sletter alle tal fra arkiverne – menneskene og deres noter bliver stående */
export async function clearArchiveStats() {
  await requireAdmin();
  await db.delete(s.interactionStats);
  await db.delete(s.archiveImports);
  revalidatePath("/admin/kunder/arkiv");
}

"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { ARCHIVE_KINDS, INTERACTION_SOURCES, type InteractionSource } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { saveArchiveSummary } from "@/lib/archive-save";
import { MAX_MESSAGE_CHARS, parseStoredMessages, type StoredMessage } from "@/lib/archive-parse";
import {
  analyzeConversations,
  genericGiftIdeas,
  suggestGifts,
  type FriendInsightsData,
  type SourcedMessage,
} from "@/lib/conversation-insights";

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
    messages: z
      .array(
        z
          .object({
            at: z.number().int().min(0).max(9_999_999_999_999),
            out: z.boolean(),
            text: z.string().max(MAX_MESSAGE_CHARS),
          })
          .strict(),
      )
      .max(100_000)
      .default([]),
  })
  .strict();

const uploadSchema = z
  .object({
    kind: z.enum(ARCHIVE_KINDS),
    fileName: z.string().trim().min(1).max(200),
    people: z.array(summarySchema).min(1),
    importId: z.number().int().positive().optional(),
  })
  .strict();

/** Lægger arkivets tal ind i interaktions-arkivet. Samme år overskrives kun, hvis tallet er højere. */
export async function importArchive(input: unknown) {
  await requireAdmin();
  const parsed = uploadSchema.safeParse(input);
  if (!parsed.success) {
    console.error("Arkiv-import afvist", parsed.error.issues.slice(0, 3));
    return { ok: false as const, error: "Arkivet kunne ikke læses. Prøv at uploade filen igen." };
  }
  try {
    const result = await saveArchiveSummary(db, parsed.data);
    revalidatePath("/admin/kunder/arkiv");
    revalidatePath("/admin/kunder");
    return { ok: true as const, ...result };
  } catch (e) {
    console.error("Arkiv-import fejlede", e);
    const reason = e instanceof Error ? e.message : "";
    if (reason.includes("ARCHIVE_ENCRYPTION_KEY")) {
      return {
        ok: false as const,
        error:
          "Beskedteksterne kunne ikke gemmes, fordi ARCHIVE_ENCRYPTION_KEY mangler eller er ugyldig. Ret nøglen i Vercel, og prøv igen.",
      };
    }
    return { ok: false as const, error: "Importen mislykkedes. Kontrollér arkivet, og prøv igen." };
  }
}

const conversationSourceSchema = z.enum(INTERACTION_SOURCES);
const idSchema = z.number().int().positive();

/** Henter og dekrypterer alle samtaler med én ven og laver overblik, årsbrevsforslag og gaveforslag. Intet gemmes. */
export async function loadFriendInsights(customerId: number): Promise<FriendInsightsData> {
  await requireAdmin();
  const empty = analyzeConversations([]);
  if (!idSchema.safeParse(customerId).success) return { ...empty, gifts: [], genericGifts: [] };
  const rows = await db
    .select({ source: s.archiveConversations.source, messages: s.archiveConversations.messages })
    .from(s.archiveConversations)
    .where(eq(s.archiveConversations.customerId, customerId));
  const messages: SourcedMessage[] = rows.flatMap((row) =>
    parseStoredMessages(row.messages).map((m) => ({ ...m, source: row.source })),
  );
  const analysis = analyzeConversations(messages);
  const products = await db
    .select({
      id: s.products.id,
      slug: s.products.slug,
      name: s.products.name,
      emoji: s.products.emoji,
      tagline: s.products.tagline,
      summary: s.products.summary,
      description: s.products.description,
      goodFor: s.products.goodFor,
    })
    .from(s.products)
    .where(eq(s.products.active, true));
  return {
    ...analysis,
    gifts: suggestGifts(analysis.themes, products),
    genericGifts: genericGiftIdeas(analysis.themes),
  };
}

/** Søger i alle gemte samtaler på tværs af venner – kun for admin */
export async function searchAllConversations(
  input: string,
): Promise<
  | { ok: true; total: number; people: number; matches: { customerId: number; name: string; source: string; at: number; out: boolean; text: string }[] }
  | { ok: false; error: string }
> {
  await requireAdmin();
  const parsed = z.string().trim().min(2).max(80).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Skriv mindst 2 tegn at søge efter." };
  const needle = parsed.data.toLocaleLowerCase("da-DK");
  const rows = await db
    .select({
      customerId: s.archiveConversations.customerId,
      name: s.customers.name,
      source: s.archiveConversations.source,
      messages: s.archiveConversations.messages,
    })
    .from(s.archiveConversations)
    .innerJoin(s.customers, eq(s.customers.id, s.archiveConversations.customerId));
  const people = new Set<number>();
  let total = 0;
  const top: { customerId: number; name: string; source: string; at: number; out: boolean; text: string }[] = [];
  for (const row of rows) {
    for (const m of parseStoredMessages(row.messages)) {
      if (!m.text.toLocaleLowerCase("da-DK").includes(needle)) continue;
      total++;
      people.add(row.customerId);
      const hit = {
        customerId: row.customerId,
        name: row.name,
        source: row.source,
        at: m.at,
        out: m.out,
        text: m.text.length > 400 ? `${m.text.slice(0, 399)}…` : m.text,
      };
      if (top.length < 100) {
        top.push(hit);
        if (top.length === 100) top.sort((a, b) => b.at - a.at);
      } else if (hit.at > top[top.length - 1].at) {
        top[top.length - 1] = hit;
        top.sort((a, b) => b.at - a.at);
      }
    }
  }
  return { ok: true, total, people: people.size, matches: top };
}

/** Tilføjer et valgt citat til vennens årsside – vises også i indsigten */
export async function addYearQuote(customerId: number, year: number, form: FormData) {
  await requireAdmin();
  if (!idSchema.safeParse(customerId).success || !Number.isInteger(year) || year < 1970 || year > 2100) return;
  const parsed = z.string().trim().min(2).max(500).safeParse(String(form.get("text") ?? ""));
  if (!parsed.success) return;
  await db.insert(s.yearQuotes).values({ customerId, year, text: parsed.data });
  revalidatePath("/", "layout");
}

export async function deleteYearQuote(quoteId: number) {
  await requireAdmin();
  if (!idSchema.safeParse(quoteId).success) return;
  await db.delete(s.yearQuotes).where(eq(s.yearQuotes.id, quoteId));
  revalidatePath("/", "layout");
}

/** Føjer en tekst til vennens “Det vi har sammen” – feltet er krypteret og med i indsigten */
export async function appendTogether(customerId: number, form: FormData) {
  await requireAdmin();
  if (!idSchema.safeParse(customerId).success) return;
  const parsed = z.string().trim().min(2).max(2000).safeParse(String(form.get("text") ?? ""));
  if (!parsed.success) return;
  const row = await db.query.customers.findFirst({
    where: eq(s.customers.id, customerId),
    columns: { together: true },
  });
  if (!row) return;
  const next = [row.together.trim(), parsed.data].filter(Boolean).join("\n\n").slice(0, 10000);
  await db.update(s.customers).set({ together: next }).where(eq(s.customers.id, customerId));
  revalidatePath("/", "layout");
}

/** Henter og dekrypterer én kildes samtaler med en ven – først når brugeren trykker “Vis samtaler” */
export async function loadCustomerConversation(customerId: number, source: InteractionSource): Promise<StoredMessage[]> {
  await requireAdmin();
  if (!Number.isInteger(customerId) || customerId <= 0) return [];
  const parsed = conversationSourceSchema.safeParse(source);
  if (!parsed.success) return [];
  const rows = await db
    .select({ messages: s.archiveConversations.messages })
    .from(s.archiveConversations)
    .where(and(eq(s.archiveConversations.customerId, customerId), eq(s.archiveConversations.source, parsed.data)));
  return rows.flatMap((row) => parseStoredMessages(row.messages)).sort((a, b) => a.at - b.at);
}

/** Sletter alle tal fra arkiverne – menneskene og deres noter bliver stående */
export async function clearArchiveStats() {
  await requireAdmin();
  await db.delete(s.archiveConversations);
  await db.delete(s.interactionStats);
  await db.delete(s.archiveImports);
  revalidatePath("/admin/kunder/arkiv");
}

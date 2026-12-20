"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { ARCHIVE_KINDS, INTERACTION_SOURCES, type InteractionSource } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { saveArchiveSummary } from "@/lib/archive-save";
import { MAX_MESSAGE_CHARS, parseStoredMessages, type StoredMessage } from "@/lib/archive-parse";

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
    return { ok: false as const, error: "Importen mislykkedes. Kontrollér arkivet, og prøv igen." };
  }
}

const conversationSourceSchema = z.enum(INTERACTION_SOURCES);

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

"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { INTERACTION_KINDS, type InteractionSource } from "@/db/schema";
import type { StoredMessage } from "@/lib/archive-parse";
import { button, esc, layout, send } from "@/lib/email";
import { loadInsightConversation } from "@/lib/insight";
import { ageAtDate, isFuzzyDate, villadsAge } from "@/lib/life-archive";
import { getSettings } from "@/lib/queries";
import { SITE_URL } from "@/lib/site";
import { PROOF_SOURCE } from "@/lib/subscription";
import { getSubscriptionForCustomer } from "@/lib/subscription-data";

/** Henter og dekrypterer én kildes samtaler for et indsigtslink – først når personen trykker “Vis samtaler” */
export async function loadInsightConversationAction(token: string, source: InteractionSource): Promise<StoredMessage[]> {
  return loadInsightConversation(token, source);
}

const proofSchema = z.object({
  date: z.string().trim().min(1, "Skriv hvornår det skete").max(10),
  kind: z.enum(INTERACTION_KINDS, "Vælg hvad det var"),
  title: z.string().trim().min(2, "Skriv en overskrift").max(200),
  body: z.string().trim().min(2, "Skriv lidt om mindet").max(5000),
});

export type ProofMemoryState = { ok?: boolean; error?: string };

/** Vennen skriver et minde, som Villads kan godkende i Livets væv – det giver et trin ned ad stigen */
export async function submitProofMemory(token: string, _prev: ProofMemoryState, form: FormData): Promise<ProofMemoryState> {
  if (!/^[A-Za-z0-9_-]{32,}$/.test(token)) return { error: "Linket virker ikke" };
  const customer = await db.query.customers.findFirst({
    where: eq(s.customers.insightToken, token),
    columns: { id: true, name: true },
  });
  if (!customer) return { error: "Linket virker ikke" };
  const subscription = await getSubscriptionForCustomer(customer.id);
  if (!subscription || subscription.status !== "aktiv") return { error: "Du har ikke et aktivt abonnement endnu" };

  const parsed = proofSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Noget gik galt" };
  const { date, kind, title, body } = parsed.data;
  if (!isFuzzyDate(date)) return { error: "Skriv datoen som fx 2004, 2004-06 eller 2004-06-21" };
  const age = ageAtDate(date);
  if (age !== null && age > villadsAge() + 0.05) return { error: "Mindet kan ikke ligge i fremtiden" };

  await db.insert(s.interactions).values({
    customerId: customer.id,
    date,
    kind,
    title,
    body,
    source: PROOF_SOURCE,
    approved: false,
  });
  revalidatePath(`/vores-venskab/${token}`);
  revalidatePath("/admin/vaev");

  after(async () => {
    const settings = await getSettings();
    if (!settings.contactEmail) return;
    await send(
      settings.contactEmail,
      `Nyt minde fra ${customer.name} klar til vurdering`,
      layout(
        `Nyt minde til vurdering 🧶`,
        `<p><b>${esc(customer.name)}</b> har skrevet et minde: “${esc(title)}”</p>
        <p>${esc(body)}</p>
        <p>Godkend det i Livets væv, hvis det beviser venskabet.</p>
        ${button(`${SITE_URL}/admin/vaev`, "Vurder i Livets væv")}`,
      ),
    );
  });
  return { ok: true };
}

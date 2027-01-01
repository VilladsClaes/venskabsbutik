"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { INTERACTION_KINDS, type InteractionSource } from "@/db/schema";
import type { StoredMessage } from "@/lib/archive-parse";
import { button, esc, layout, send } from "@/lib/email";
import {
  clearFriendAttempts,
  createFriendSession,
  destroyFriendSession,
  friendClientIpHash,
  friendLockedFor,
  hashPasscode,
  hasFriendAccess,
  normalizePasscode,
  recordFailedFriendAttempt,
  validatePasscode,
  verifyPasscode,
} from "@/lib/friend-auth";
import { getFriendGateInfo, loadInsightConversation } from "@/lib/insight";
import { ageAtDate, isFuzzyDate, villadsAge } from "@/lib/life-archive";
import { getSettings } from "@/lib/queries";
import { SITE_URL } from "@/lib/site";
import { PROOF_SOURCE } from "@/lib/subscription";
import { getSubscriptionForCustomer } from "@/lib/subscription-data";

export type PasscodeActionState = { ok?: boolean; error?: string };

/** Første besøg på vennens side: sætter pinkode eller kodeord og åbner sessionen */
export async function setupFriendPasscode(
  token: string,
  _prev: PasscodeActionState,
  form: FormData,
): Promise<PasscodeActionState> {
  const gate = await getFriendGateInfo(token);
  if (!gate) return { error: "Linket virker ikke" };
  if (gate.friendPasscodeHash) {
    return { error: "Der er allerede sat en kode på siden. Log ind med din kode i stedet." };
  }
  const passcode = String(form.get("passcode") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const valid = validatePasscode(passcode);
  if (!valid.ok) return { error: valid.error };
  if (normalizePasscode(confirm) !== valid.value) return { error: "Koderne stemmer ikke overens" };

  const hash = hashPasscode(valid.value);
  const nextVer = gate.friendPasscodeVersion + 1;
  const remember = form.get("remember") === "on";

  const updated = await db
    .update(s.customers)
    .set({
      friendPasscodeHash: hash,
      friendPasscodeSetAt: new Date(),
      friendPasscodeVersion: nextVer,
    })
    .where(and(eq(s.customers.id, gate.id), isNull(s.customers.friendPasscodeHash)))
    .returning({ id: s.customers.id });
  if (updated.length === 0) {
    return { error: "Der er allerede sat en kode på siden. Log ind med din kode i stedet." };
  }

  await createFriendSession(gate.id, nextVer, remember);
  revalidatePath(`/vores-venskab/${token}`, "layout");
  return { ok: true };
}

/** Efterfølgende besøg: låser vennens side op med pinkode eller kodeord */
export async function unlockFriendPage(
  token: string,
  _prev: PasscodeActionState,
  form: FormData,
): Promise<PasscodeActionState> {
  const gate = await getFriendGateInfo(token);
  if (!gate || !gate.friendPasscodeHash) return { error: "Linket virker ikke" };

  const ipHash = await friendClientIpHash();
  const minutes = await friendLockedFor(gate.id, ipHash);
  if (minutes > 0) return { error: `For mange forsøg. Prøv igen om ${minutes} min.` };

  const passcode = String(form.get("passcode") ?? "");
  if (!verifyPasscode(passcode, gate.friendPasscodeHash)) {
    await recordFailedFriendAttempt(gate.id, ipHash);
    return { error: "Forkert pinkode eller kodeord" };
  }

  await clearFriendAttempts(gate.id, ipHash);
  await createFriendSession(gate.id, gate.friendPasscodeVersion, form.get("remember") === "on");
  revalidatePath(`/vores-venskab/${token}`, "layout");
  return { ok: true };
}

/** Låser vennens side på denne enhed */
export async function lockFriendPage(token: string) {
  await destroyFriendSession();
  revalidatePath(`/vores-venskab/${token}`, "layout");
}

/** Skifter vennens pinkode eller kodeord og udløber andre sessioner */
export async function changeFriendPasscode(
  token: string,
  _prev: PasscodeActionState,
  form: FormData,
): Promise<PasscodeActionState> {
  const gate = await getFriendGateInfo(token);
  if (!gate || !gate.friendPasscodeHash) return { error: "Linket virker ikke" };
  const access = await hasFriendAccess(gate);
  if (!access.granted || access.viaAdmin) return { error: "Lås siden op med din nuværende kode først" };

  const ipHash = await friendClientIpHash();
  const minutes = await friendLockedFor(gate.id, ipHash);
  if (minutes > 0) return { error: `For mange forsøg. Prøv igen om ${minutes} min.` };

  const currentPasscode = String(form.get("currentPasscode") ?? "");
  if (!verifyPasscode(currentPasscode, gate.friendPasscodeHash)) {
    await recordFailedFriendAttempt(gate.id, ipHash);
    return { error: "Den nuværende kode er forkert" };
  }

  const newPasscode = String(form.get("newPasscode") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const valid = validatePasscode(newPasscode);
  if (!valid.ok) return { error: valid.error };
  if (normalizePasscode(confirm) !== valid.value) return { error: "De nye koder stemmer ikke overens" };

  const hash = hashPasscode(valid.value);
  const nextVer = gate.friendPasscodeVersion + 1;
  await clearFriendAttempts(gate.id, ipHash);
  await db
    .update(s.customers)
    .set({
      friendPasscodeHash: hash,
      friendPasscodeSetAt: new Date(),
      friendPasscodeVersion: nextVer,
    })
    .where(eq(s.customers.id, gate.id));

  await createFriendSession(gate.id, nextVer, true);
  revalidatePath(`/vores-venskab/${token}`, "layout");
  return { ok: true };
}

/** Henter og dekrypterer én kildes samtaler for et indsigtslink – først når personen trykker “Vis samtaler” */
export async function loadInsightConversationAction(token: string, source: InteractionSource): Promise<StoredMessage[]> {
  const gate = await getFriendGateInfo(token);
  if (!gate) return [];
  const access = await hasFriendAccess(gate);
  if (!access.granted) return [];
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
  const gate = await getFriendGateInfo(token);
  if (!gate) return { error: "Linket virker ikke" };
  const access = await hasFriendAccess(gate);
  if (!access.granted) return { error: "Lås din side op med din kode først" };

  const subscription = await getSubscriptionForCustomer(gate.id);
  if (!subscription || subscription.status !== "aktiv") return { error: "Du har ikke et aktivt abonnement endnu" };

  const parsed = proofSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Noget gik galt" };
  const { date, kind, title, body } = parsed.data;
  if (!isFuzzyDate(date)) return { error: "Skriv datoen som fx 2004, 2004-06 eller 2004-06-21" };
  const age = ageAtDate(date);
  if (age !== null && age > villadsAge() + 0.05) return { error: "Mindet kan ikke ligge i fremtiden" };

  await db.insert(s.interactions).values({
    customerId: gate.id,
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
      `Nyt minde fra ${gate.name} klar til vurdering`,
      layout(
        `Nyt minde til vurdering 🧶`,
        `<p><b>${esc(gate.name)}</b> har skrevet et minde: “${esc(title)}”</p>
        <p>${esc(body)}</p>
        <p>Godkend det i Livets væv, hvis det beviser venskabet.</p>
        ${button(`${SITE_URL}/admin/vaev`, "Vurder i Livets væv")}`,
      ),
    );
  });
  return { ok: true };
}

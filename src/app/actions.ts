"use server";

import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db, schema as s } from "@/db";
import { DAILY_BONUS_SLUG, pickDaily } from "@/lib/daily";
import { button, esc, layout, send, sendOrderEmails } from "@/lib/email";
import { GIFT_CARD_SLUG } from "@/lib/gift-card";
import { SITE_URL } from "@/lib/site";
import { FRIEND_TYPE_INFO, formatMonthly, SUBSCRIPTION_METHODS, tierForProofs } from "@/lib/subscription";
import { cryptoAmount, cryptoRateDkk, getPaymentConfig, STRIPE_MIN_OERE } from "@/lib/payments";
import { getSettings } from "@/lib/queries";
import { createCheckoutSession } from "@/lib/stripe";
import { safeEqual } from "@/lib/tokens";
import { FRIEND_TYPES, PAYMENT_METHODS, type PaymentDetails } from "@/db/schema";

/* ---------- Bestilling ---------- */

const orderSchema = z.object({
  customer: z.object({
    name: z.string().trim().min(1, "Skriv dit navn").max(120),
    email: z.string().trim().max(200).email("Ugyldig e-mail").or(z.literal("")),
    phone: z.string().trim().max(30),
    nickname: z.string().trim().max(60),
    allowMention: z.boolean(),
  }),
  note: z.string().trim().max(2000),
  payment: z.object({
    method: z.enum(PAYMENT_METHODS),
    barterOffer: z.string().trim().max(1000).optional(),
    cryptoCoin: z.string().trim().max(10).optional(),
  }),
  gift: z
    .object({
      enabled: z.boolean(),
      recipient: z.string().trim().max(80),
      message: z.string().trim().max(1000),
    })
    .optional(),
  items: z
    .array(
      z.object({
        productId: z.number().int(),
        variantId: z.number().int().optional(),
        customPrice: z.number().int().positive().optional(),
        quantity: z.number().int().min(1).max(999),
        answers: z.record(z.string(), z.string().max(2000)),
      }),
    )
    .min(1, "Kurven er tom")
    .max(50),
  website: z.string().max(0).optional(), // honningfælde mod spam-robotter
});

/** "2026-10-10T07:30" -> "lørdag 10. oktober 2026 kl. 07.30" */
function prettyAnswer(kind: string, value: string) {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/);
  if (!m || (kind !== "date" && kind !== "datetime")) return value;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
  const day = d.toLocaleDateString("da-DK", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return m[4] ? `${day} kl. ${m[4]}.${m[5]}` : day;
}

export type OrderInput = z.infer<typeof orderSchema>;
export type OrderResult =
  | { ok: true; orderNumber: string; token: string; redirectUrl?: string }
  | { ok: false; error: string };

export async function createOrder(input: OrderInput): Promise<OrderResult> {
  const parsed = orderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Ugyldige oplysninger" };
  const { customer, items, note, gift, payment } = parsed.data;
  const settings = await getSettings();
  const payCfg = getPaymentConfig(settings);
  if (!payCfg.enabled.includes(payment.method)) return { ok: false, error: "Den betalingsmåde er ikke tilgængelig lige nu" };
  if (payment.method === "venskab" && (payment.barterOffer ?? "").length < 5)
    return { ok: false, error: "Fortæl hvad du vil give til gengæld 💛" };
  if (gift?.enabled && !gift.recipient) return { ok: false, error: "Skriv navnet på den, gaven er til" };
  if (!customer.email && !customer.phone)
    return { ok: false, error: "Skriv enten din e-mail eller dit telefonnummer, så jeg kan kontakte dig" };

  const productIds = [...new Set(items.map((i) => i.productId))];
  const products = await db.query.products.findMany({
    where: inArray(s.products.id, productIds),
    with: { variants: true, questions: true },
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  if (products.some((p) => p.slug === GIFT_CARD_SLUG) && (!gift?.enabled || !gift.recipient))
    return { ok: false, error: "Skriv navnet på den, gavekortet er til" };

  const lines: Omit<typeof s.orderItems.$inferInsert, "orderId">[] = [];
  for (const item of items) {
    const p = byId.get(item.productId);
    if (!p || !p.active) return { ok: false, error: "Et af produkterne findes ikke længere – fjern det fra kurven" };
    if (p.isActivity) return { ok: false, error: `"${p.name}" er en aktivitet – tilmeld dig en dato på produktsiden` };

    const variant = item.variantId ? p.variants.find((v) => v.id === item.variantId && v.active) : undefined;
    if (item.variantId && !variant) return { ok: false, error: `Udgaven af "${p.name}" findes ikke længere` };
    if (!item.variantId && p.variants.some((v) => v.active))
      return { ok: false, error: `Vælg en udgave af "${p.name}"` };

    let unitPrice = variant?.price ?? p.price;
    let quantity = item.quantity;
    if (p.priceKind === "custom") {
      const cp = item.customPrice;
      if (!cp || cp % 100 !== (p.priceEndsWith ?? 0) || (p.minPrice != null && cp < p.minPrice))
        return { ok: false, error: `Beløbet for "${p.name}" er ugyldigt` };
      unitPrice = cp;
      quantity = 1;
    } else if (p.priceKind === "fixed") {
      quantity = 1;
    }

    const answers = p.questions.map((q) => ({
      question: q.label,
      answer: prettyAnswer(q.kind, (item.answers[String(q.id)] ?? "").trim()),
    }));
    const missing = p.questions.find((q, i) => q.required && !answers[i].answer);
    if (missing) return { ok: false, error: `Svar på "${missing.label}" for ${p.name}` };

    lines.push({
      productId: p.id,
      variantId: variant?.id ?? null,
      productName: p.name,
      variantName: variant?.name ?? null,
      unitPrice,
      quantity,
      lineTotal: unitPrice * quantity,
      answers: answers.filter((a) => a.answer),
    });
  }

  // Dagens venskab: køber man dagens udvalgte, følger en gratis bonus med
  const candidates = await db.query.products.findMany({
    where: and(eq(s.products.active, true), eq(s.products.isActivity, false)),
    columns: { id: true, slug: true },
  });
  const daily = pickDaily(candidates.filter((c) => c.slug !== DAILY_BONUS_SLUG));
  if (daily && lines.some((l) => l.productId === daily.id)) {
    const bonus = await db.query.products.findFirst({
      where: eq(s.products.slug, DAILY_BONUS_SLUG),
      with: { variants: { where: eq(s.productVariants.active, true), orderBy: asc(s.productVariants.sortOrder), limit: 1 } },
    });
    if (bonus?.active) {
      lines.push({
        productId: bonus.id,
        variantId: bonus.variants[0]?.id ?? null,
        productName: bonus.name,
        variantName: bonus.variants[0]?.name ?? null,
        unitPrice: 0,
        quantity: 1,
        lineTotal: 0,
        isBonus: true,
        answers: [{ question: "Bonus", answer: "Gratis med Dagens venskab 🎁" }],
      });
    }
  }

  const total = lines.reduce((n, l) => n + (l.lineTotal ?? 0), 0);
  if (payment.method === "stripe" && total < STRIPE_MIN_OERE)
    return { ok: false, error: "Kortbetaling kræver mindst 2,50 kr. – vælg en anden betalingsmåde" };

  let paymentDetails: PaymentDetails | null = null;
  if (payment.method === "venskab") paymentDetails = { barterOffer: payment.barterOffer };
  if (payment.method === "crypto") {
    const wallet = payCfg.wallets.find((w) => w.coin === payment.cryptoCoin) ?? payCfg.wallets[0];
    const rate = await cryptoRateDkk(wallet.coin);
    if (!rate) return { ok: false, error: "Kunne ikke hente kryptokursen lige nu – prøv igen om lidt" };
    paymentDetails = {
      crypto: {
        coin: wallet.coin,
        network: wallet.network,
        address: wallet.address,
        amount: cryptoAmount(wallet.coin, total, rate),
        rateDkk: rate,
        quotedAt: new Date().toISOString(),
      },
    };
  }
  const token = randomBytes(18).toString("base64url");
  const giftToken = gift?.enabled ? randomBytes(18).toString("base64url") : null;
  const email = customer.email.toLowerCase() || null;
  const phone = customer.phone.replace(/\s/g, "") || null;

  const created = await db.transaction(async (tx) => {
    // Genkend kunder der har købt før (på e-mail eller telefon)
    const matchers = [email ? eq(s.customers.email, email) : undefined, phone ? eq(s.customers.phone, phone) : undefined].filter(
      (m) => m !== undefined,
    );
    const existing = await tx.query.customers.findFirst({ where: or(...matchers) });
    let customerId: number;
    if (existing) {
      customerId = existing.id;
      await tx
        .update(s.customers)
        .set({
          name: customer.name,
          email: email ?? existing.email,
          phone: phone ?? existing.phone,
          nickname: customer.nickname || existing.nickname,
          allowMention: customer.allowMention,
        })
        .where(eq(s.customers.id, existing.id));
    } else {
      const [c] = await tx
        .insert(s.customers)
        .values({ name: customer.name, email, phone, nickname: customer.nickname || null, allowMention: customer.allowMention })
        .returning({ id: s.customers.id });
      customerId = c.id;
    }

    const [order] = await tx
      .insert(s.orders)
      .values({
        orderNumber: `tmp-${token}`,
        accessToken: token,
        customerId,
        total,
        customerNote: note,
        isGift: !!gift?.enabled,
        giftRecipient: gift?.enabled ? gift.recipient : null,
        giftMessage: gift?.enabled ? gift.message : null,
        giftToken,
        paymentMethod: payment.method,
        paymentDetails,
      })
      .returning({ id: s.orders.id });
    const number = `VC-${1000 + order.id}`;
    await tx.update(s.orders).set({ orderNumber: number }).where(eq(s.orders.id, order.id));
    await tx.insert(s.orderItems).values(lines.map((l) => ({ ...l, orderId: order.id })));
    return { number, id: order.id };
  });
  const orderNumber = created.number;

  // Kortbetaling: send kunden videre til Stripes betalingsside
  let redirectUrl: string | undefined;
  if (payment.method === "stripe") {
    try {
      const session = await createCheckoutSession({ id: created.id, orderNumber, accessToken: token, total, email });
      await db.update(s.orders).set({ stripeSessionId: session.id }).where(eq(s.orders.id, created.id));
      redirectUrl = session.url;
    } catch (e) {
      console.error("Stripe fejlede", e);
      // Ordren findes stadig – kunden kan prøve igen eller vælge en anden betalingsmåde på ordresiden
    }
  }

  // Bekræftelser sendes efter svaret, så kunden ikke venter på e-mailen
  after(async () => {
    await sendOrderEmails(
      {
        orderNumber,
        accessToken: token,
        total,
        status: "afventer_betaling",
        paymentMethod: payment.method,
        paymentDetails,
        isGift: !!gift?.enabled,
        giftRecipient: gift?.recipient ?? null,
        customer: { name: customer.name, email, phone },
        items: lines.map((l) => ({
          productName: l.productName,
          variantName: l.variantName ?? null,
          quantity: l.quantity ?? 1,
          lineTotal: l.lineTotal,
          isBonus: !!l.isBonus,
        })),
      },
      payCfg,
      settings.contactEmail,
    );
  });

  return { ok: true, orderNumber, token, redirectUrl };
}

/* ---------- Anmeldelser ---------- */

const testimonialSchema = z.object({
  productId: z.coerce.number().int(),
  authorName: z.string().trim().min(1, "Skriv dit navn").max(60),
  rating: z.coerce.number().int().min(1).max(5),
  text: z.string().trim().min(5, "Skriv lidt mere 😊").max(1000),
  emoji: z.string().trim().max(8).default("😊"),
  website: z.string().max(0).optional(),
});

export type TestimonialState = { ok?: boolean; error?: string };

export async function submitTestimonial(_prev: TestimonialState, form: FormData): Promise<TestimonialState> {
  const parsed = testimonialSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Noget gik galt" };
  const { productId, authorName, rating, text, emoji } = parsed.data;
  const data = { productId, authorName, rating, text, emoji };
  const product = await db.query.products.findFirst({ where: eq(s.products.id, data.productId) });
  if (!product) return { error: "Produktet findes ikke" };
  await db.insert(s.testimonials).values({ ...data, emoji: data.emoji || "😊", status: "pending" });
  return { ok: true };
}

/* ---------- Betaling fra ordresiden ---------- */

async function orderByToken(orderNumber: string, token: string) {
  const order = await db.query.orders.findFirst({
    where: eq(s.orders.orderNumber, orderNumber),
    with: { customer: { columns: { email: true } } },
  });
  if (!order || !safeEqual(token, order.accessToken)) return null;
  return order;
}

/** Kunden skifter betalingsmåde, mens ordren stadig afventer betaling */
export async function switchPaymentMethod(orderNumber: string, token: string, form: FormData) {
  const order = await orderByToken(orderNumber, token);
  if (!order || order.status !== "afventer_betaling") return;
  const method = String(form.get("method")) as (typeof PAYMENT_METHODS)[number];
  const cfg = getPaymentConfig(await getSettings());
  if (!cfg.enabled.includes(method)) return;
  let paymentDetails: PaymentDetails | null = null;
  if (method === "venskab") {
    const offer = String(form.get("barterOffer") ?? "").trim().slice(0, 1000);
    if (offer.length < 5) return;
    paymentDetails = { barterOffer: offer };
  }
  if (method === "crypto") {
    const coin = String(form.get("cryptoCoin") ?? "");
    const wallet = cfg.wallets.find((w) => w.coin === coin) ?? cfg.wallets[0];
    const rate = await cryptoRateDkk(wallet.coin);
    if (!rate) return;
    paymentDetails = {
      crypto: {
        coin: wallet.coin,
        network: wallet.network,
        address: wallet.address,
        amount: cryptoAmount(wallet.coin, order.total, rate),
        rateDkk: rate,
        quotedAt: new Date().toISOString(),
      },
    };
  }
  await db.update(s.orders).set({ paymentMethod: method, paymentDetails }).where(eq(s.orders.id, order.id));
  if (method === "stripe") await startStripePayment(orderNumber, token);
  revalidatePath(`/ordre/${orderNumber}`);
}

/** Opretter en ny Stripe-betalingsside og sender kunden derhen */
export async function startStripePayment(orderNumber: string, token: string) {
  const order = await orderByToken(orderNumber, token);
  if (!order || order.status !== "afventer_betaling" || order.total < STRIPE_MIN_OERE) return;
  const session = await createCheckoutSession({
    id: order.id,
    orderNumber: order.orderNumber,
    accessToken: order.accessToken,
    total: order.total,
    email: order.customer.email,
  });
  await db
    .update(s.orders)
    .set({ stripeSessionId: session.id, paymentMethod: "stripe" })
    .where(eq(s.orders.id, order.id));
  redirect(session.url);
}

/* ---------- Venskabsabonnement ---------- */

const subscriptionSchema = z.object({
  name: z.string().trim().min(1, "Skriv dit navn").max(80),
  email: z.string().trim().email("Skriv en gyldig e-mail").max(120),
  phone: z.string().trim().max(20).optional(),
  friendType: z.enum(FRIEND_TYPES, "Vælg hvem du er i mit liv"),
  friendsSince: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Vælg hvornår vi blev venner"),
  method: z.enum(SUBSCRIPTION_METHODS, "Vælg hvordan du vil betale"),
  note: z.string().trim().max(500).default(""),
  website: z.string().max(0).optional(),
});

export type SubscriptionState = {
  ok?: boolean;
  error?: string;
  price?: number;
  tierName?: string;
  pagePath?: string;
  sentByEmail?: boolean;
};

export async function subscribeFriendship(_prev: SubscriptionState, form: FormData): Promise<SubscriptionState> {
  const parsed = subscriptionSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Noget gik galt" };
  const { name, email, phone, friendType, friendsSince: since, method, note } = parsed.data;
  const friendsSince = new Date(`${since}T12:00:00`);
  const now = new Date();
  if (Number.isNaN(friendsSince.getTime()) || friendsSince > now) return { error: "Vi kan ikke blive venner i fremtiden 🔮" };
  if (friendsSince.getFullYear() < 1900) return { error: "Så gamle venner er vi vist ikke" };

  // Vennen får sin egen side med køb, fælles minder og formularen til at bevise venskabet
  const emailClean = email.toLowerCase();
  const existing = await db.query.customers.findFirst({ where: eq(s.customers.email, emailClean) });
  let customerId: number;
  let token: string;
  if (existing) {
    customerId = existing.id;
    token = existing.insightToken ?? randomBytes(24).toString("base64url");
    await db
      .update(s.customers)
      .set({
        phone: phone || existing.phone,
        ...(existing.insightToken ? {} : { insightToken: token, insightCreatedAt: new Date(), insightViewedAt: null }),
      })
      .where(eq(s.customers.id, existing.id));
  } else {
    token = randomBytes(24).toString("base64url");
    const [created] = await db
      .insert(s.customers)
      .values({ name, email: emailClean, phone: phone || null, insightToken: token, insightCreatedAt: new Date() })
      .returning({ id: s.customers.id });
    customerId = created.id;
  }

  await db.insert(s.friendshipSubscriptions).values({
    name,
    email: emailClean,
    phone: phone || null,
    friendType,
    customerId,
    friendsSince,
    method,
    note,
  });
  const tier = tierForProofs(friendsSince, 0, now);
  const pageUrl = `${SITE_URL}/vores-venskab/${token}`;

  after(async () => {
    const settings = await getSettings();
    const first = esc(name.split(" ")[0]);
    const type = FRIEND_TYPE_INFO[friendType];
    await send(
      emailClean,
      "Velkommen til venskabsabonnementet 💌",
      layout(
        `Velkommen, ${first}! 🎉`,
        `<p>Du er her som <b>${type.emoji} ${esc(type.label)}</b> og starter på trinnet <b>${tier.emoji} ${esc(tier.name)}</b> til <b>${formatMonthly(tier.price)}</b> om måneden.</p>
        <p>Din side er klar: der kan du se, hvad du har købt, vores fælles venskabstidslinje og hvad vi har sammen. Første gang du åbner linket, vælger du din egen pinkode eller kodeord.</p>
        <p>Med abonnementet kan du selv tilføje minder til vores fælles tidslinje. Hvert minde jeg godkender i Livets væv giver et trin ned ad stigen – så falder prisen 10 kr.</p>
        ${button(pageUrl, "Åbn min side")}`,
      ),
    );
    if (settings.contactEmail)
      await send(
        settings.contactEmail,
        `Nyt venskabsabonnement: ${name} (${formatMonthly(tier.price)}/md.)`,
        layout(
          `${esc(name)} vil abonnere på dig 🛎️`,
          `<p>${esc(email)} ${phone ? esc(phone) : ""}</p><p>${type.emoji} ${esc(type.label)} · venner siden ${since} · ${tier.emoji} ${esc(tier.name)} · betaler med ${esc(method)}</p>
          <p><a href="${pageUrl}">${pageUrl}</a></p>
          ${note ? `<p>“${esc(note)}”</p>` : ""}${button(`${SITE_URL}/admin/abonnementer`, "Åbn abonnementer")}`,
        ),
      );
  });
  return {
    ok: true,
    price: tier.price,
    tierName: tier.name,
    pagePath: existing ? undefined : `/vores-venskab/${token}`,
    sentByEmail: Boolean(existing),
  };
}

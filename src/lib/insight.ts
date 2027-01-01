import { and, asc, desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { INTERACTION_SOURCES, type InteractionSource } from "@/db/schema";
import { parseStoredMessages, type StoredMessage } from "./archive-parse";

async function insightCustomerId(token: string) {
  if (!/^[A-Za-z0-9_-]{32,}$/.test(token)) return null;
  const c = await db.query.customers.findFirst({ where: eq(s.customers.insightToken, token), columns: { id: true } });
  return c?.id ?? null;
}

/** Letvægtsopslag til kode-skærmen – læser aldrig krypterede arkivfelter */
export async function getFriendGateInfo(token: string) {
  if (!/^[A-Za-z0-9_-]{32,}$/.test(token)) return null;
  const c = await db.query.customers.findFirst({
    where: eq(s.customers.insightToken, token),
    columns: {
      id: true,
      name: true,
      nickname: true,
      relation: true,
      friendPasscodeHash: true,
      friendPasscodeSetAt: true,
      friendPasscodeVersion: true,
    },
  });
  return c ?? null;
}

/**
 * Alt butikken har gemt om én person – det de har ret til at se og tage med sig (GDPR art. 15 og 20).
 * Kun hemmelige nøgler og rent tekniske felter er udeladt; noter og betragtninger er med.
 * Selve beskedteksterne hentes først med loadInsightConversation eller getInsightConversations.
 */
export async function getInsight(token: string) {
  if (!/^[A-Za-z0-9_-]{32,}$/.test(token)) return null;
  const c = await db.query.customers.findFirst({
    where: eq(s.customers.insightToken, token),
    with: {
      periods: { orderBy: asc(s.friendPeriods.fromAge) },
      interactions: { orderBy: asc(s.interactions.date) },
      yearNotes: { orderBy: asc(s.yearNotes.year) },
      yearQuotes: { orderBy: [asc(s.yearQuotes.year), asc(s.yearQuotes.id)], columns: { id: true, year: true, text: true } },
      interactionStats: {
        orderBy: asc(s.interactionStats.firstAt),
        columns: { source: true, handle: true, firstAt: true, lastAt: true, years: true },
      },
      archiveConversations: {
        orderBy: asc(s.archiveConversations.id),
        columns: { source: true, handle: true, messageCount: true },
      },
      orders: {
        orderBy: desc(s.orders.createdAt),
        columns: {
          orderNumber: true,
          status: true,
          paymentMethod: true,
          total: true,
          customerNote: true,
          isGift: true,
          giftRecipient: true,
          giftMessage: true,
          adminNote: true,
          paidAt: true,
          deliveredAt: true,
          createdAt: true,
        },
        with: {
          items: { columns: { productName: true, variantName: true, unitPrice: true, quantity: true, lineTotal: true, answers: true } },
        },
      },
    },
  });
  if (!c) return null;
  return c;
}

export type Insight = NonNullable<Awaited<ReturnType<typeof getInsight>>>;

/** Henter og dekrypterer én kildes samtaler for et indsigtslink – først når de vises */
export async function loadInsightConversation(token: string, source: InteractionSource): Promise<StoredMessage[]> {
  if (!INTERACTION_SOURCES.includes(source)) return [];
  const customerId = await insightCustomerId(token);
  if (!customerId) return [];
  const rows = await db
    .select({ messages: s.archiveConversations.messages })
    .from(s.archiveConversations)
    .where(and(eq(s.archiveConversations.customerId, customerId), eq(s.archiveConversations.source, source)));
  return rows.flatMap((row) => parseStoredMessages(row.messages)).sort((a, b) => a.at - b.at);
}

/** Alle samtaler med beskeder – bruges kun til JSON-eksporten, når personen selv henter sine data */
export async function getInsightConversations(token: string) {
  const customerId = await insightCustomerId(token);
  if (!customerId) return null;
  return db.query.archiveConversations.findMany({
    where: eq(s.archiveConversations.customerId, customerId),
    orderBy: asc(s.archiveConversations.id),
    columns: { source: true, handle: true, messageCount: true, messages: true },
  });
}

type InsightConversation = NonNullable<Awaited<ReturnType<typeof getInsightConversations>>>[number];

/** Maskinlæsbar udgave til download */
export function insightExport(c: Insight, conversations: InsightConversation[]) {
  return {
    eksporteret: new Date().toISOString(),
    dataansvarlig: "Villads Claes · Venskabsbutikken",
    forklaring:
      "Alle oplysninger Venskabsbutikken har om dig. Perioder er angivet i Villads' alder. Datoer for øjeblikke kan være upræcise (år eller måned). Beskeder og opkald er antal pr. år talt ud fra Villads' arkiver. Selve samtalerne står under samtaler – de ligger krypteret i databasen.",
    person: {
      navn: c.name,
      email: c.email,
      telefon: c.phone,
      daeknavn: c.nickname,
      maaNaevnes: c.allowMention,
      relation: c.relation,
      foedselsaar: c.birthYear,
      saadanMoedtesVi: c.howWeMet,
      hvadVilladsVedOmDig: c.aboutThem,
      detViHarSammen: c.together,
      noter: c.notes,
      oprettet: c.createdAt,
      opdateret: c.updatedAt,
    },
    perioder: c.periods.map((p) => ({ fraAlder: p.fromAge, tilAlder: p.toAge, intensitet: p.intensity, beskrivelse: p.label })),
    oejeblikke: c.interactions.map((i) => ({ dato: i.date, type: i.kind, overskrift: i.title, tekst: i.body, kilde: i.source })),
    beskederOgOpkald: c.interactionStats.map((st) => ({
      kilde: st.source,
      nummerEllerAdresse: st.handle,
      foerste: st.firstAt,
      seneste: st.lastAt,
      antalPrAar: st.years,
    })),
    samtaler: conversations.map((conv) => ({
      kilde: conv.source,
      nummerEllerAdresse: conv.handle,
      antalBeskeder: conv.messageCount,
      beskeder: parseStoredMessages(conv.messages).map((m) => ({
        tidspunkt: new Date(m.at).toISOString(),
        fra: m.out ? "Villads" : c.name,
        tekst: m.text,
      })),
    })),
    samtaleCitater: c.yearQuotes.map((q) => ({ aar: q.year, tekst: q.text })),
    aaretsGangHilsner: c.yearNotes.map((n) => ({ aar: n.year, tekst: n.body })),
    ordrer: c.orders,
  };
}

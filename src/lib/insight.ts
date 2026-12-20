import { asc, desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { parseStoredMessages } from "./archive-parse";

/**
 * Alt butikken har gemt om én person – det de har ret til at se og tage med sig (GDPR art. 15 og 20).
 * Kun hemmelige nøgler og rent tekniske felter er udeladt; noter og betragtninger er med.
 */
export async function getInsight(token: string) {
  if (!/^[A-Za-z0-9_-]{32,}$/.test(token)) return null;
  const c = await db.query.customers.findFirst({
    where: eq(s.customers.insightToken, token),
    with: {
      periods: { orderBy: asc(s.friendPeriods.fromAge) },
      interactions: { orderBy: asc(s.interactions.date) },
      yearNotes: { orderBy: asc(s.yearNotes.year) },
      interactionStats: {
        orderBy: asc(s.interactionStats.firstAt),
        columns: { source: true, handle: true, firstAt: true, lastAt: true, years: true },
      },
      archiveConversations: {
        orderBy: asc(s.archiveConversations.id),
        columns: { source: true, handle: true, messageCount: true, messages: true },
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

/** Maskinlæsbar udgave til download */
export function insightExport(c: Insight) {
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
    samtaler: c.archiveConversations.map((conv) => ({
      kilde: conv.source,
      nummerEllerAdresse: conv.handle,
      antalBeskeder: conv.messageCount,
      beskeder: parseStoredMessages(conv.messages).map((m) => ({
        tidspunkt: new Date(m.at).toISOString(),
        fra: m.out ? "Villads" : c.name,
        tekst: m.text,
      })),
    })),
    aaretsGangHilsner: c.yearNotes.map((n) => ({ aar: n.year, tekst: n.body })),
    ordrer: c.orders,
  };
}

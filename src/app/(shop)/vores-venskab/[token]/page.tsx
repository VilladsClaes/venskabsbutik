import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { after } from "next/server";
import { ArchiveConversations } from "@/components/archive-conversations";
import { ArchiveStats } from "@/components/archive-stats";
import { FriendPasscodeGate } from "@/components/friend-passcode-gate";
import { FriendPasscodeSettings, LockFriendPageButton } from "@/components/friend-passcode-settings";
import { ProofMemoryForm } from "@/components/proof-memory-form";
import { loadInsightConversationAction } from "./actions";
import { LifeTimeline } from "@/components/life-timeline";
import { PrintButton } from "@/components/print-button";
import { db, schema as s } from "@/db";
import { hasFriendAccess } from "@/lib/friend-auth";
import { getFriendGateInfo, getInsight } from "@/lib/insight";
import {
  activeSpan,
  ageAtDate,
  formatFuzzyDate,
  INTENSITY_LABELS,
  INTERACTION_INFO,
  RELATION_INFO,
  SOURCE_INFO,
  villadsAge,
} from "@/lib/life-archive";
import { formatKr } from "@/lib/money";
import { STATUS_INFO } from "@/lib/order-status";
import { getSettings } from "@/lib/queries";
import {
  FRIEND_TYPE_INFO,
  formatDuration,
  formatMonthly,
  maxTierIndexForMonths,
  monthsBetween,
  nextProofTier,
  TIERS,
  tierForProofs,
} from "@/lib/subscription";
import { approvedProofCount, getSubscriptionForCustomer } from "@/lib/subscription-data";
import { yearOf } from "@/lib/wrapped";

export const metadata: Metadata = {
  title: "Vores venskab",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function OurFriendshipPage({ params }: PageProps<"/vores-venskab/[token]">) {
  const { token } = await params;
  const gate = await getFriendGateInfo(token);
  if (!gate) notFound();
  const access = await hasFriendAccess(gate);
  if (!access.granted) {
    const settings = await getSettings();
    const rel = gate.relation ? RELATION_INFO[gate.relation] : RELATION_INFO.andet;
    const firstName = (gate.nickname || gate.name).split(" ")[0];
    return (
      <FriendPasscodeGate
        token={token}
        firstName={firstName}
        emoji={rel.emoji}
        hasPasscode={Boolean(gate.friendPasscodeHash)}
        contactEmail={settings.contactEmail ?? "villadsclaes@gmail.com"}
      />
    );
  }

  const c = await getInsight(token);
  if (!c) notFound();
  if (!access.viaAdmin) {
    after(() => db.update(s.customers).set({ insightViewedAt: new Date() }).where(eq(s.customers.id, c.id)));
  }

  const [settings, letters, subscription, proofs] = await Promise.all([
    getSettings(),
    db.query.yearLetters.findMany({ where: eq(s.yearLetters.published, true), columns: { year: true } }),
    getSubscriptionForCustomer(c.id),
    approvedProofCount(c.id),
  ]);
  const ourYears = [...new Set(c.interactions.map((i) => yearOf(i.date)))]
    .filter((y) => letters.some((l) => l.year === y))
    .sort((a, b) => b - a);
  const contact = settings.contactEmail ?? "villadsclaes@gmail.com";
  const nowAge = villadsAge();
  const rel = c.relation ? RELATION_INFO[c.relation] : RELATION_INFO.andet;
  const firstName = (c.nickname || c.name).split(" ")[0];
  const span = activeSpan(c.periods);
  const now = new Date();
  const subMonths = subscription ? monthsBetween(subscription.friendsSince, now) : 0;
  const subType = subscription ? FRIEND_TYPE_INFO[subscription.friendType] : null;
  const subTier = subscription ? tierForProofs(subscription.friendsSince, proofs, now) : null;
  const subNext = subscription ? nextProofTier(subscription.friendsSince, proofs, now) : null;
  const subMaxTier = subscription ? TIERS[maxTierIndexForMonths(subMonths)] : null;
  const moments = c.interactions.flatMap((i) => {
    const age = ageAtDate(i.date);
    return age === null ? [] : [{ age, emoji: INTERACTION_INFO[i.kind].emoji, title: i.title }];
  });
  const text = (label: string, value: string) =>
    value.trim() ? (
      <div>
        <h3 className="font-bold">{label}</h3>
        <p className="mt-1 whitespace-pre-line">{value}</p>
      </div>
    ) : null;

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-12">
      {access.viaAdmin && (
        <p className="rounded-xl border-2 border-dashed border-ink bg-white p-3 text-center text-sm font-semibold">
          👀 Admin-forhåndsvisning:{" "}
          {gate.friendPasscodeHash
            ? `${firstName} har sat en kode på sin side.`
            : `${firstName} har ikke sat en kode endnu – den vælges ved første besøg.`}
        </p>
      )}
      <header className="space-y-2 text-center">
        <p className="text-5xl" aria-hidden="true">
          {rel.emoji}
        </p>
        <h1 className="text-4xl font-bold sm:text-5xl">Hej {firstName}, her er vores venskab</h1>
        <p className="text-lg text-ink-soft">
          Her er vores fælles venskabstidslinje og alt, hvad jeg har skrevet ned om dig og os. Det er dit, og du må se det hele.
        </p>
        {!access.viaAdmin && (
          <div className="pt-1">
            <LockFriendPageButton token={token} />
          </div>
        )}
      </header>

      {ourYears.length > 0 && (
        <nav className="flex flex-wrap justify-center gap-2" aria-label="Vores år">
          {ourYears.map((y) => (
            <a key={y} href={`/vores-venskab/${token}/${y}`} className="btn btn-sun">
              💌 Vores {y}
            </a>
          ))}
        </nav>
      )}

      {subscription && subType && subTier && subMaxTier && (
        <section className="card space-y-4 bg-mint/30 p-5">
          <h2 className="text-2xl font-bold">Dit venskabsabonnement</h2>
          <p className="text-lg">
            Du er her som <strong>{subType.emoji} {subType.label}</strong> og har kendt mig i{" "}
            <strong>{formatDuration(subMonths)}</strong>.
            {subscription.status === "opsagt" && <> Abonnementet er opsagt.</>}
          </p>
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div className="rounded-2xl bg-white/80 p-3">
              <dt className="font-bold text-ink-soft">Dit trin</dt>
              <dd className="font-display text-lg">{subTier.emoji} {subTier.name} · trin {subTier.year}</dd>
            </div>
            <div className="rounded-2xl bg-white/80 p-3">
              <dt className="font-bold text-ink-soft">Din pris</dt>
              <dd className="font-display text-lg">{formatMonthly(subTier.price)}/md.</dd>
            </div>
            <div className="rounded-2xl bg-white/80 p-3">
              <dt className="font-bold text-ink-soft">Godkendte minder</dt>
              <dd className="font-display text-lg">{proofs}</dd>
            </div>
          </dl>
          {subNext ? (
            <p>
              Næste trin er <strong>{subNext.emoji} {subNext.name}</strong> til {formatMonthly(subNext.price)}/md. Skriv et
              minde nedenfor – når jeg har godkendt det i Livets væv, falder prisen.
            </p>
          ) : (
            <p>
              {proofs >= subMaxTier.year - 1
                ? "Du er på det højeste trin, dit kendskab til mig giver adgang til. 🫶"
                : `Dit kendskab til mig rækker til trin ${subMaxTier.year} (${subMaxTier.name}). Skriv et minde for at komme videre.`}
            </p>
          )}
          <div id="tilfoej-minde" className="scroll-mt-24 rounded-2xl border-[3px] border-ink bg-white p-4">
            <h3 className="font-display text-xl font-bold">Tilføj et minde til vores fælles tidslinje 🧶</h3>
            <p className="mb-3 text-sm text-ink-soft">
              Hvert godkendt minde giver ét trin ned ad stigen. Mindet gemmes i vores fælles interaktioner og vises her
              på siden.
            </p>
            {subscription.status === "aktiv" ? (
              <ProofMemoryForm token={token} />
            ) : (
              <p className="text-sm text-ink-soft">Abonnementet er opsagt – skriv til mig, hvis du vil i gang igen.</p>
            )}
          </div>
        </section>
      )}

      <section className="card space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl font-bold">Vores fælles tidslinje{span && <span className="text-ink-soft"> · {span}</span>}</h2>
          {subscription?.status === "aktiv" && (
            <a href="#tilfoej-minde" className="btn btn-sun !px-3 !py-1.5 text-sm">
              ➕ Tilføj et minde til tidslinjen
            </a>
          )}
        </div>
        <LifeTimeline
          periods={c.periods}
          moments={moments}
          color={rel.color}
          nowAge={nowAge}
          label={`Tidslinje over ${firstName} i Villads' liv fra 0 til 100 år`}
        />
        {c.periods.length > 0 && (
          <ul className="space-y-1 text-sm">
            {c.periods.map((p, i) => (
              <li key={i}>
                Da jeg var {Math.floor(p.fromAge)}–{p.toAge === null ? "nu" : Math.ceil(p.toAge)}: {INTENSITY_LABELS[p.intensity].toLowerCase()}
                {p.label && <> · {p.label}</>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {(c.howWeMet || c.together || c.aboutThem) && (
        <section className="card space-y-4 p-5">
          {text("Sådan mødtes vi", c.howWeMet)}
          {text("Det vi har sammen", c.together)}
          {text("Det jeg ved om dig", c.aboutThem)}
        </section>
      )}

      {c.interactionStats.length > 0 && (
        <ArchiveStats
          stats={c.interactionStats}
          name={c.name}
          headingClass="text-2xl"
          note="Talt ud fra mine arkiver – antal og datoer pr. år."
        />
      )}

      {c.archiveConversations.length > 0 && (
        <ArchiveConversations
          name={c.name}
          conversations={c.archiveConversations}
          loadMessages={loadInsightConversationAction.bind(null, token)}
          headingClass="text-2xl"
          intro="Det, jeg har gemt af beskedtekster fra vores arkiver. De ligger krypteret i databasen."
        />
      )}

      {c.yearQuotes.length > 0 && (
        <section className="card space-y-4 p-5">
          <h2 className="text-2xl font-bold">Citater fra vores samtaler</h2>
          {c.yearQuotes.map((q) => (
            <blockquote key={q.id} className="rounded-xl bg-cream p-4">
              <p className="text-lg">“{q.text}”</p>
              <footer className="mt-1 text-sm text-ink-soft">{q.year}</footer>
            </blockquote>
          ))}
        </section>
      )}

      {c.interactions.length > 0 && (
        <section className="card space-y-4 p-5">
          <h2 className="text-2xl font-bold">Vores øjeblikke ({c.interactions.length})</h2>
          <ol className="space-y-3">
            {c.interactions.map((i, n) => (
              <li key={n} className="flex gap-3">
                <span className="text-2xl" aria-hidden="true">
                  {INTERACTION_INFO[i.kind].emoji}
                </span>
                <div>
                  <p className="text-sm text-ink-soft">
                    {formatFuzzyDate(i.date)} · {INTERACTION_INFO[i.kind].label} · kilde: {SOURCE_INFO[i.source].toLowerCase()}
                    {i.source === "venskab" && !i.approved && <> · ⏳ afventer vurdering</>}
                    {i.source === "venskab" && i.approved && <> · ✅ godkendt</>}
                  </p>
                  <p className="font-bold">{i.title}</p>
                  {i.body && <p className="whitespace-pre-line text-sm">{i.body}</p>}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {subscription?.status !== "aktiv" && (
        <section className="card flex flex-wrap items-center justify-between gap-4 bg-mint/25 p-5">
          <div className="space-y-1">
            <h2 className="text-xl font-bold">Vil du også tilføje minder til vores tidslinje? 🧶</h2>
            <p className="text-sm text-ink-soft">
              Med et venskabsabonnement kan du selv skrive minder ind på vores fælles tidslinje – og prisen falder, hver
              gang jeg godkender et minde i Livets væv.
            </p>
          </div>
          <Link href="/abonnement" className="btn btn-coral">
            Se venskabsabonnementet →
          </Link>
        </section>
      )}

      {c.orders.length > 0 && (
        <section className="card space-y-3 p-5">
          <h2 className="text-2xl font-bold">Det du har købt i butikken</h2>
          <ul className="space-y-2">
            {c.orders.map((o) => (
              <li key={o.orderNumber} className="flex flex-wrap justify-between gap-2 border-b-2 border-ink/10 pb-2">
                <span>
                  <b>{o.orderNumber}</b> · {o.items.map((it) => it.productName).join(", ")}
                </span>
                <span>
                  {STATUS_INFO[o.status].emoji} {formatKr(o.total)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card space-y-4 bg-cream p-5">
        <h2 className="text-2xl font-bold">Dine oplysninger og dine rettigheder</h2>
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="font-bold">Navn</dt>
          <dd>{c.name}</dd>
          <dt className="font-bold">E-mail</dt>
          <dd>{c.email ?? "–"}</dd>
          <dt className="font-bold">Telefon</dt>
          <dd>{c.phone ?? "–"}</dd>
          <dt className="font-bold">Fødselsår</dt>
          <dd>{c.birthYear ?? "–"}</dd>
          <dt className="font-bold">Må nævnes</dt>
          <dd>{c.allowMention ? "Ja, med fornavn eller dæknavn" : "Nej"}</dd>
          {c.notes.trim() && (
            <>
              <dt className="font-bold">Mine noter</dt>
              <dd className="whitespace-pre-line">{c.notes}</dd>
            </>
          )}
        </dl>
        <p className="text-sm">
          Du har ret til at få rettet, hvad der er forkert, få slettet det hele eller sige nej til, at jeg gemmer det.
          Skriv til{" "}
          <a className="font-bold underline" href={`mailto:${contact}?subject=${encodeURIComponent("Vores venskab – mine data")}`}>
            {contact}
          </a>
          , så ordner jeg det inden for en måned. Du kan også klage til Datatilsynet.
        </p>
        <div className="flex flex-wrap gap-3">
          <a href={`/vores-venskab/${token}/data`} className="btn btn-sun">
            ⬇️ Download alle mine data (JSON)
          </a>
          <PrintButton />
        </div>
        <p className="text-xs text-ink-soft">
          Linket er personligt og beskyttet med din pinkode eller dit kodeord.
        </p>
        {!access.viaAdmin && <FriendPasscodeSettings token={token} />}
      </section>
    </div>
  );
}

import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { AdminTitle, formatDate } from "@/components/admin-ui";
import { ArchiveImport } from "@/components/archive-import";
import { ARCHIVE_SOURCE_EMOJI, ARCHIVE_SOURCE_LABEL } from "@/components/archive-stats";
import { ClearArchiveButton } from "@/components/clear-archive";
import { ConversationSearch } from "@/components/conversation-search";
import { db, schema as s } from "@/db";
import type { InteractionSource } from "@/db/schema";
import { ARCHIVE_LABEL, type ArchiveKind } from "@/lib/archive-parse";

const SOURCE_EMOJI = ARCHIVE_SOURCE_EMOJI;
const SOURCE_LABEL = ARCHIVE_SOURCE_LABEL;

type Friend = {
  id: number;
  name: string;
  sources: Set<InteractionSource>;
  total: number;
  years: Record<string, number>;
  firstAt: string;
  lastAt: string;
};

export default async function ArchivePage() {
  const [stats, imports, convTotals, allOrders] = await Promise.all([
    db
      .select({
        customerId: s.interactionStats.customerId,
        name: s.customers.name,
        source: s.interactionStats.source,
        years: s.interactionStats.years,
        firstAt: s.interactionStats.firstAt,
        lastAt: s.interactionStats.lastAt,
      })
      .from(s.interactionStats)
      .innerJoin(s.customers, eq(s.customers.id, s.interactionStats.customerId)),
    db.select().from(s.archiveImports).orderBy(desc(s.archiveImports.createdAt)).limit(20),
    db
      .select({
        customerId: s.archiveConversations.customerId,
        name: s.customers.name,
        total: sql<number>`coalesce(sum(${s.archiveConversations.messageCount}), 0)`,
      })
      .from(s.archiveConversations)
      .innerJoin(s.customers, eq(s.customers.id, s.archiveConversations.customerId))
      .groupBy(s.archiveConversations.customerId),
    db.select({ customerId: s.orders.customerId, createdAt: s.orders.createdAt }).from(s.orders),
  ]);

  const friends = new Map<number, Friend>();
  for (const row of stats) {
    let friend = friends.get(row.customerId);
    if (!friend) {
      friend = {
        id: row.customerId,
        name: row.name,
        sources: new Set(),
        total: 0,
        years: {},
        firstAt: row.firstAt,
        lastAt: row.lastAt,
      };
      friends.set(row.customerId, friend);
    }
    friend.sources.add(row.source);
    friend.firstAt = row.firstAt < friend.firstAt ? row.firstAt : friend.firstAt;
    friend.lastAt = row.lastAt > friend.lastAt ? row.lastAt : friend.lastAt;
    for (const [year, count] of Object.entries(row.years)) {
      friend.years[year] = (friend.years[year] ?? 0) + count;
      friend.total += count;
    }
  }
  const top = [...friends.values()].sort((a, b) => b.total - a.total).slice(0, 100);
  const totalMessages = [...friends.values()].reduce((n, f) => n + f.total, 0);

  const CONVERSATION_SOURCES = ["sms", "email", "sociale_medier"] as const;
  const friendsWithConversations = [...friends.values()].filter((f) => CONVERSATION_SOURCES.some((src) => f.sources.has(src)));
  const sourceCoverage = CONVERSATION_SOURCES.map((source) => ({
    source,
    count: friendsWithConversations.filter((f) => f.sources.has(source)).length,
  }));
  const missingSourceFriends = friendsWithConversations
    .filter((f) => CONVERSATION_SOURCES.some((source) => !f.sources.has(source)))
    .sort((a, b) => b.total - a.total)
    .slice(0, 15);

  const lastOrder = new Map<number, Date>();
  for (const order of allOrders) {
    if (order.customerId === null) continue;
    const prev = lastOrder.get(order.customerId);
    if (!prev || order.createdAt > prev) lastOrder.set(order.customerId, order.createdAt);
  }
  const giftCutoff = new Date().getTime() - 365 * 24 * 60 * 60 * 1000;
  const toRemember = convTotals
    .map((row) => ({
      customerId: row.customerId,
      name: row.name,
      total: Number(row.total),
      lastOrder: lastOrder.get(row.customerId) ?? null,
    }))
    .filter((row) => !row.lastOrder || row.lastOrder.getTime() < giftCutoff)
    .sort((a, b) => b.total - a.total)
    .slice(0, 20);

  return (
    <div className="max-w-6xl space-y-6">
      <AdminTitle sub="Upload SMS'er, opkald, e-mails og Facebook-beskeder. Se hvem du har talt mest med gennem årene.">
        Interaktions-arkivet 🗂️
      </AdminTitle>
      <div className="flex flex-wrap gap-4">
        <Link href="/admin/kunder" className="font-semibold underline">← Tilbage til kunder</Link>
        <Link href="/admin/kunder/import" className="font-semibold underline">Importér venner</Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4">
          <span className="block text-sm text-ink-soft">Venner med beskeder</span>
          <b className="font-display text-3xl">{friends.size}</b>
        </div>
        <div className="card p-4">
          <span className="block text-sm text-ink-soft">Beskeder og opkald</span>
          <b className="font-display text-3xl">{totalMessages.toLocaleString("da-DK")}</b>
        </div>
        <div className="card p-4">
          <span className="block text-sm text-ink-soft">Uploadede arkiver</span>
          <b className="font-display text-3xl">{imports.length}</b>
        </div>
      </div>

      <section className="card space-y-4 p-5">
        <h2 className="text-xl font-bold">Upload et arkiv</h2>
        <ArchiveImport />
      </section>

      <ConversationSearch />

      <section className="card overflow-hidden">
        <div className="p-5">
          <h2 className="text-xl font-bold">Hvem har du talt mest med? 🏆</h2>
          <p className="text-sm text-ink-soft">
            Ranglisten tæller beskeder og opkald pr. år fra arkiverne. Uploader du en nyere eksport, bliver året opdateret – ikke
            dobbelttalt.
          </p>
        </div>
        {top.length === 0 ? (
          <p className="px-5 pb-5 text-ink-soft">Ingen arkiver endnu. Upload en fil ovenfor for at komme i gang.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-ink text-white">
                <tr>
                  <th className="px-4 py-2">#</th>
                  <th className="px-4 py-2">Ven</th>
                  <th className="px-4 py-2">Kilder</th>
                  <th className="px-4 py-2 text-right">Beskeder</th>
                  <th className="px-4 py-2">Periode</th>
                  <th className="min-w-40 px-4 py-2">Beskeder pr. år</th>
                </tr>
              </thead>
              <tbody>
                {top.map((friend, i) => {
                  const years = Object.keys(friend.years).sort();
                  const max = Math.max(1, ...Object.values(friend.years));
                  return (
                    <tr key={friend.id} className={i % 2 ? "bg-cream/60" : "bg-white"}>
                      <td className="px-4 py-2 font-bold">{i + 1}</td>
                      <td className="px-4 py-2">
                        <Link href={`/admin/kunder/${friend.id}`} className="font-bold underline">
                          {friend.name}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2">
                        {[...friend.sources].map((source) => (
                          <span key={source} title={SOURCE_LABEL[source] ?? source} className="mr-1">
                            {SOURCE_EMOJI[source] ?? "💬"}
                          </span>
                        ))}
                      </td>
                      <td className="px-4 py-2 text-right font-display font-bold">
                        {friend.total.toLocaleString("da-DK")}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2 text-ink-soft">
                        {friend.firstAt.slice(0, 4)}–{friend.lastAt.slice(0, 4)}
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex items-end gap-0.5" role="img"
                          aria-label={`${friend.name}: ${years.map((y) => `${y} ${friend.years[y]}`).join(", ")}`}>
                          {years.map((year) => (
                            <span
                              key={year}
                              className="inline-block w-2 rounded-sm bg-ocean"
                              style={{ height: `${8 + (32 * friend.years[year]) / max}px`, opacity: 0.35 + (0.65 * friend.years[year]) / max }}
                              title={`${year}: ${friend.years[year]} beskeder og opkald`}
                            />
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {imports.length > 0 && (
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5">
            <h2 className="text-xl font-bold">Uploadede filer</h2>
            <ClearArchiveButton />
          </div>
          <table className="w-full text-left text-sm">
            <thead className="bg-ink text-white">
              <tr>
                <th className="px-4 py-2">Kilde</th>
                <th className="px-4 py-2">Fil</th>
                <th className="px-4 py-2 text-right">Personer</th>
                <th className="px-4 py-2 text-right">Beskeder</th>
                <th className="px-4 py-2">Importeret</th>
              </tr>
            </thead>
            <tbody>
              {imports.map((row) => (
                <tr key={row.id} className="border-t border-ink/10">
                  <td className="px-4 py-2 font-semibold">{ARCHIVE_LABEL[row.kind as ArchiveKind] ?? row.kind}</td>
                  <td className="max-w-64 truncate px-4 py-2" title={row.fileName}>{row.fileName}</td>
                  <td className="px-4 py-2 text-right">{row.personCount}</td>
                  <td className="px-4 py-2 text-right">{row.messageCount.toLocaleString("da-DK")}</td>
                  <td className="whitespace-nowrap px-4 py-2">{formatDate(row.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="text-xl font-bold">📊 Dækning af arkivet</h2>
          <p className="text-sm text-ink-soft">
            Hvilke kilder der er med for vennerne med samtaler. Upload en ny eksport for at dække flere år.
          </p>
        </div>
        <ul className="flex flex-wrap gap-3">
          {sourceCoverage.map((c) => (
            <li key={c.source} className="rounded-xl bg-cream px-4 py-2">
              <span className="block text-sm text-ink-soft">
                {ARCHIVE_SOURCE_EMOJI[c.source]} {ARCHIVE_SOURCE_LABEL[c.source]}
              </span>
              <b className="font-display text-2xl">{c.count.toLocaleString("da-DK")}</b>{" "}
              <span className="text-sm text-ink-soft">af {friendsWithConversations.length.toLocaleString("da-DK")} venner</span>
            </li>
          ))}
        </ul>
        {missingSourceFriends.length > 0 ? (
          <details>
            <summary className="cursor-pointer font-semibold">
              Vis venner, der mangler en kilde ({friendsWithConversations.filter((f) => CONVERSATION_SOURCES.some((src) => !f.sources.has(src))).length.toLocaleString("da-DK")})
            </summary>
            <ul className="mt-2 space-y-1 text-sm">
              {missingSourceFriends.map((f) => (
                <li key={f.id}>
                  <Link href={`/admin/kunder/${f.id}`} className="font-semibold underline">
                    {f.name}
                  </Link>{" "}
                  <span className="text-ink-soft">
                    – mangler {CONVERSATION_SOURCES.filter((src) => !f.sources.has(src)).map((src) => ARCHIVE_SOURCE_LABEL[src]).join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        ) : (
          <p className="text-sm text-ink-soft">Alle venner med samtaler har både SMS, e-mail og Facebook i arkivet.</p>
        )}
      </section>

      <section className="card space-y-4 p-5">
        <div>
          <h2 className="text-xl font-bold">🎁 Venner at huske på</h2>
          <p className="text-sm text-ink-soft">
            Intern huskeliste: venner med mange beskeder i arkivet, som ikke har fået en gave eller ordre inden for de sidste 12
            måneder. Vises ikke for vennen.
          </p>
        </div>
        {toRemember.length === 0 ? (
          <p className="text-sm text-ink-soft">Ingen venner på listen lige nu.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {toRemember.map((f) => (
              <li key={f.customerId} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ink/10 pb-1">
                <span>
                  <Link href={`/admin/kunder/${f.customerId}`} className="font-semibold underline">
                    {f.name}
                  </Link>{" "}
                  <span className="text-ink-soft">· {f.total.toLocaleString("da-DK")} beskeder</span>
                </span>
                <span className="text-ink-soft">
                  {f.lastOrder ? `Sidste ordre ${formatDate(f.lastOrder, false)}` : "Ingen ordrer endnu"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-sm text-ink-soft">
        Analysen bygger kun på arkiver, du selv har uploadet. Beskedteksterne ligger krypteret i databasen og vises kun for
        dig og i vennens indsigtslink.
      </p>
    </div>
  );
}

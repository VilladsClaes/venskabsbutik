"use client";

import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { CopyButton } from "@/components/copy-button";
import { addInteraction, addPeriod, saveYearNote } from "@/app/admin/actions";
import { addYearQuote, appendTogether, deleteYearQuote, loadFriendInsights } from "@/app/admin/archive-actions";
import { CONVERSATION_SOURCES, SOURCE_LABEL, type FriendInsightsData, type InsightQuote } from "@/lib/conversation-insights";

const EMOJI: Record<string, string> = { sms: "📱", email: "✉️", sociale_medier: "📘" };
const dateFormat = new Intl.DateTimeFormat("da-DK", { dateStyle: "medium", timeStyle: "short" });
const dateOnly = new Intl.DateTimeFormat("da-DK", { dateStyle: "medium" });

const sourceLabel = (s: string) => `${EMOJI[s] ?? "💬"} ${SOURCE_LABEL[s] ?? s}`;
const num = (n: number) => n.toLocaleString("da-DK");

function QuoteLine({ q, name, onAdd }: { q: InsightQuote; name: string; onAdd?: ReactNode }) {
  return (
    <li className="rounded-xl bg-cream p-3 text-sm">
      <p className="whitespace-pre-line break-words">“{q.text}”</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-soft">
        <span>
          {q.out ? "Villads" : name.split(" ")[0] || name} · {dateFormat.format(new Date(q.at))} · {sourceLabel(q.source)}
        </span>
        {onAdd}
      </div>
    </li>
  );
}

/** Analyser og forslag til årsbrev, gave, faste temaer og arkivdækning. Henter først data, når man trykker. */
export function FriendInsights({
  customerId,
  name,
  yearNotes,
  yearQuotes,
  periodLabels,
  momentTitles,
}: {
  customerId: number;
  name: string;
  yearNotes: { year: number; body: string }[];
  yearQuotes: { id: number; year: number; text: string }[];
  periodLabels: string[];
  momentTitles: string[];
}) {
  const [data, setData] = useState<FriendInsightsData | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [draftText, setDraftText] = useState("");

  function load() {
    setError("");
    startTransition(async () => {
      try {
        const result = await loadFriendInsights(customerId);
        setData(result);
        const firstYear = result.years[0]?.year ?? null;
        setSelectedYear(firstYear);
        if (firstYear !== null) {
          const saved = yearNotes.find((n) => n.year === firstYear)?.body;
          const draft = result.years.find((y) => y.year === firstYear)?.draft;
          setDraftText(saved || draft || "");
        }
      } catch {
        setError("Kunne ikke hente analysen. Prøv igen.");
      }
    });
  }

  function chooseYear(year: number) {
    const saved = yearNotes.find((n) => n.year === year)?.body;
    const draft = data?.years.find((y) => y.year === year)?.draft;
    setSelectedYear(year);
    setDraftText(saved || draft || "");
  }

  const first = name.split(" ")[0] || name;
  const yearData = data?.years.find((y) => y.year === selectedYear) ?? null;
  const chosenQuotes = selectedYear === null ? [] : yearQuotes.filter((q) => q.year === selectedYear);
  const savedNote = selectedYear === null ? undefined : yearNotes.find((n) => n.year === selectedYear)?.body;
  const presentSources = new Set((data?.coverage ?? []).flatMap((c) => c.sources.map((s) => s.source)));
  const missingOverall = CONVERSATION_SOURCES.filter((s) => !presentSources.has(s));
  const togetherText = data
    ? [
        data.themes.length ? `Faste temaer fra samtalerne: ${data.themes.slice(0, 4).map((t) => `“${t.term}”`).join(", ")}.` : "",
        data.phrases.length ? `Faste vendinger fra samtalerne: ${data.phrases.slice(0, 4).map((p) => `“${p.term}”`).join(", ")}.` : "",
      ]
        .filter(Boolean)
        .join(" ")
    : "";

  return (
    <section className="card space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">✨ Analyser og forslag</h2>
          <p className="text-sm text-ink-soft">
            Overblik, årsbrevsforslag, gaveidéer og opfølgning ud fra samtalernes arkiv. Samtalerne dekrypteres først, når du
            trykker. Intet gemmes, før du selv trykker gem.
          </p>
        </div>
        {!data && (
          <button type="button" className="btn btn-sun !py-1.5 text-sm" disabled={pending} onClick={load}>
            {pending ? "Henter og analyserer …" : "Hent overblik og forslag"}
          </button>
        )}
      </div>

      {error && (
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-coral" role="alert">
          {error}
          <button type="button" className="btn btn-white !py-1.5 text-sm" onClick={load}>
            Prøv igen
          </button>
        </p>
      )}

      {data && (
        <>
          <section className="space-y-3 rounded-2xl bg-cream p-4">
            <h3 className="font-bold">Overblik</h3>
            <p className="text-sm">{data.overview.summary}</p>
            <div className="flex flex-wrap gap-2 text-sm">
              <span className="rounded-full bg-white px-3 py-1 font-semibold">💬 {num(data.overview.total)} beskeder</span>
              <span className="rounded-full bg-white px-3 py-1 font-semibold">
                ⬆️ {num(data.overview.sent)} fra Villads
              </span>
              <span className="rounded-full bg-white px-3 py-1 font-semibold">
                ⬇️ {num(data.overview.received)} fra {first}
              </span>
              {data.overview.topSource && (
                <span className="rounded-full bg-white px-3 py-1 font-semibold">
                  Mest {sourceLabel(data.overview.topSource)}
                </span>
              )}
            </div>
            {data.themes.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold">Temaer:</span>
                {data.themes.slice(0, 6).map((t) => (
                  <span key={t.term} className="rounded-full bg-white px-2.5 py-0.5">
                    {t.term} <span className="text-ink-soft">({t.count})</span>
                  </span>
                ))}
              </div>
            )}
            {data.overview.quotes.length > 0 && (
              <ul className="space-y-2">
                {data.overview.quotes.map((q, i) => (
                  <QuoteLine key={`${q.at}-${i}`} q={q} name={name} />
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3 rounded-2xl bg-cream p-4">
            <h3 className="font-bold">🎁 Gaveforslag</h3>
            {data.gifts.length === 0 && data.genericGifts.length === 0 && (
              <p className="text-sm text-ink-soft">
                Ingen direkte match endnu. Brug temaerne og citaterne ovenfor som inspiration til en personlig gave.
              </p>
            )}
            {data.gifts.length > 0 && (
              <ul className="space-y-2">
                {data.gifts.map((g) => (
                  <li key={g.product.id} className="rounded-xl bg-white p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link href={`/tjenester/${g.product.slug}`} target="_blank" className="font-bold underline">
                        {g.product.emoji} {g.product.name}
                      </Link>
                      <span className="text-xs text-ink-soft">Matcher: {g.matched.join(", ")}</span>
                    </div>
                    <p className="mt-1 text-ink-soft">{g.product.tagline}</p>
                    {g.quote && <p className="mt-2">“{g.quote.text}”</p>}
                  </li>
                ))}
              </ul>
            )}
            {data.genericGifts.length > 0 && (
              <ul className="space-y-2">
                {data.genericGifts.map((g) => (
                  <li key={g.idea} className="rounded-xl bg-white p-3 text-sm">
                    <p className="font-semibold">💡 {g.idea}</p>
                    <p className="text-xs text-ink-soft">Fra temaet “{g.matched}”</p>
                    {g.quote && <p className="mt-1">“{g.quote.text}”</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3 rounded-2xl bg-cream p-4">
            <h3 className="font-bold">🔁 Faste temaer og vendinger</h3>
            {data.themes.length === 0 && data.phrases.length === 0 ? (
              <p className="text-sm text-ink-soft">Ingen gentagne temaer fundet endnu.</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2 text-sm">
                  {data.themes.map((t) => (
                    <span key={`t-${t.term}`} className="rounded-full bg-white px-2.5 py-0.5">
                      {t.term} <span className="text-ink-soft">({t.count})</span>
                    </span>
                  ))}
                  {data.phrases.map((p) => (
                    <span key={`p-${p.term}`} className="rounded-full bg-sun/60 px-2.5 py-0.5">
                      “{p.term}” <span className="text-ink-soft">({p.count})</span>
                    </span>
                  ))}
                </div>
                {togetherText && (
                  <div className="space-y-2">
                    <p className="whitespace-pre-line rounded-xl bg-white p-3 text-sm">{togetherText}</p>
                    <form action={appendTogether.bind(null, customerId)}>
                      <input type="hidden" name="text" value={togetherText} />
                      <button className="btn btn-sun !py-1.5 text-sm">Føj til “Det vi har sammen”</button>
                    </form>
                    <p className="text-xs text-ink-soft">Føjes til feltet ovenfor og vises også i indsigtslinket.</p>
                  </div>
                )}
              </>
            )}
          </section>

          {data.years.length > 0 && (
            <section className="space-y-3 rounded-2xl bg-cream p-4">
              <h3 className="font-bold">💌 Årsbrev og citater til årssiden</h3>
              <div className="flex flex-wrap gap-2">
                {data.years.map((y) => (
                  <button
                    key={y.year}
                    type="button"
                    onClick={() => chooseYear(y.year)}
                    className={`rounded-full border-2 border-ink px-3 py-1 text-sm font-semibold ${
                      y.year === selectedYear ? "bg-sun" : "bg-white hover:bg-cream"
                    }`}
                  >
                    {y.year} ({num(y.count)})
                  </button>
                ))}
              </div>
              {yearData && selectedYear !== null && (
                <div className="space-y-3">
                  <p className="text-sm">
                    <b>{yearData.year}:</b> {num(yearData.count)} beskeder ({num(yearData.sent)} fra Villads,{" "}
                    {num(yearData.received)} fra {first}) · {yearData.sources.map((s) => sourceLabel(s.source)).join(", ")}
                  </p>
                  {yearData.themes.length > 0 && (
                    <p className="text-sm">
                      <b>Temaer:</b> {yearData.themes.map((t) => t.term).join(", ")}
                    </p>
                  )}
                  {yearData.quotes.length > 0 && (
                    <ul className="space-y-2">
                      {yearData.quotes.map((q, i) => {
                        const added = chosenQuotes.some((c) => c.text === q.text);
                        return (
                          <QuoteLine
                            key={`${q.at}-${i}`}
                            q={q}
                            name={name}
                            onAdd={
                              added ? (
                                <span className="font-semibold">På årssiden ✓</span>
                              ) : (
                                <form action={addYearQuote.bind(null, customerId, yearData.year)}>
                                  <input type="hidden" name="text" value={q.text} />
                                  <button className="btn btn-white !px-3 !py-1 text-xs">Brug på årssiden</button>
                                </form>
                              )
                            }
                          />
                        );
                      })}
                    </ul>
                  )}
                  {chosenQuotes.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-sm font-semibold">Valgte citater til {yearData.year}:</p>
                      <ul className="space-y-1">
                        {chosenQuotes.map((q) => (
                          <li key={q.id} className="flex items-start justify-between gap-2 rounded-xl bg-white p-2 text-sm">
                            <span>“{q.text}”</span>
                            <form action={deleteYearQuote.bind(null, q.id)}>
                              <button className="text-xs font-semibold text-coral underline">Fjern</button>
                            </form>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <form action={saveYearNote.bind(null, customerId, selectedYear)} className="space-y-2">
                    <label className="block text-sm font-bold">
                      Personlig hilsen til {yearData.year} (vises på “Vores {yearData.year}” og i indsigten)
                      <textarea
                        name="body"
                        value={draftText}
                        onChange={(event) => setDraftText(event.target.value)}
                        className="input mt-1 min-h-28"
                      />
                    </label>
                    {savedNote && <p className="text-xs text-ink-soft">Der ligger allerede en hilsen for året – gem for at overskrive.</p>}
                    <div className="flex flex-wrap gap-2">
                      <button className="btn btn-sun !py-1.5 text-sm">Gem som personlig hilsen</button>
                      <CopyButton value={draftText} label={`hilsen for ${yearData.year}`} />
                    </div>
                  </form>
                </div>
              )}
            </section>
          )}

          <section className="space-y-3 rounded-2xl bg-cream p-4">
            <h3 className="font-bold">🗓️ Perioder og øjeblikke</h3>
            {data.periods.length === 0 && data.moments.length === 0 && (
              <p className="text-sm text-ink-soft">Ingen forslag fundet endnu.</p>
            )}
            {data.periods.length > 0 && (
              <ul className="space-y-2">
                {data.periods.map((p) => {
                  const exists = periodLabels.includes(p.label);
                  return (
                    <li key={p.label} className="flex flex-wrap items-start justify-between gap-2 rounded-xl bg-white p-3 text-sm">
                      <div>
                        <p className="font-semibold">
                          {p.fromYear}–{p.toYear} · Villads var {Math.floor(p.fromAge)}
                          {p.toAge === null ? " år og frem" : `–${Math.ceil(p.toAge)} år`}
                        </p>
                        <p className="text-ink-soft">
                          {p.reason} Foreslået intensitet: {"●".repeat(p.intensity)}
                          <span className="text-ink/20">{"●".repeat(5 - p.intensity)}</span>
                        </p>
                      </div>
                      {exists ? (
                        <span className="text-xs font-semibold text-ink-soft">Findes allerede</span>
                      ) : (
                        <form action={addPeriod.bind(null, customerId)}>
                          <input type="hidden" name="fromAge" value={p.fromAge} />
                          <input type="hidden" name="toAge" value={p.toAge === null ? "" : p.toAge} />
                          <input type="hidden" name="intensity" value={p.intensity} />
                          <input type="hidden" name="label" value={p.label} />
                          <button className="btn btn-sun !py-1 text-sm">Tilføj periode</button>
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {data.moments.length > 0 && (
              <ul className="space-y-2">
                {data.moments.map((m) => {
                  const exists = momentTitles.includes(m.title);
                  return (
                    <li key={m.title} className="flex flex-wrap items-start justify-between gap-2 rounded-xl bg-white p-3 text-sm">
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {m.title} · {m.date}
                        </p>
                        <p className="text-ink-soft">{m.body}</p>
                      </div>
                      {exists ? (
                        <span className="text-xs font-semibold text-ink-soft">Findes allerede</span>
                      ) : (
                        <form action={addInteraction.bind(null, customerId)}>
                          <input type="hidden" name="date" value={m.date} />
                          <input type="hidden" name="title" value={m.title} />
                          <input type="hidden" name="kind" value={m.kind} />
                          <input type="hidden" name="source" value={m.source} />
                          <input type="hidden" name="body" value={m.body} />
                          <button className="btn btn-sun !py-1 text-sm">Tilføj øjeblik</button>
                        </form>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="space-y-3 rounded-2xl bg-cream p-4">
            <h3 className="font-bold">💬 Opfølgning</h3>
            {data.followUps.length === 0 ? (
              <p className="text-sm text-ink-soft">Ingen emner fra de seneste 2–18 måneder at følge op på endnu.</p>
            ) : (
              <ul className="space-y-2">
                {data.followUps.map((f, i) => (
                  <li key={`${f.at}-${i}`} className="rounded-xl bg-white p-3 text-sm">
                    <p className="text-xs text-ink-soft">{dateOnly.format(new Date(f.at))}</p>
                    <p className="mt-1 whitespace-pre-line break-words">“{f.text}”</p>
                    <p className="mt-1 font-semibold">{f.suggestion}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3 rounded-2xl bg-cream p-4">
            <h3 className="font-bold">📊 Dækning af arkivet</h3>
            {missingOverall.length > 0 && (
              <p className="text-sm">
                Arkivet mangler helt: <b>{missingOverall.map((s) => sourceLabel(s)).join(", ")}</b>. Upload en ny eksport for at
                dække flere år.
              </p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-ink-soft">
                    <th className="py-1 pr-3 font-semibold">År</th>
                    <th className="py-1 pr-3 text-right font-semibold">Beskeder</th>
                    <th className="py-1 pr-3 font-semibold">Kilder</th>
                    <th className="py-1 font-semibold">Bemærkning</th>
                  </tr>
                </thead>
                <tbody>
                  {data.coverage.map((c) => (
                    <tr key={c.year} className="border-t border-ink/10">
                      <th scope="row" className="py-1 pr-3 font-bold">
                        {c.year}
                      </th>
                      <td className="py-1 pr-3 text-right tabular-nums">{num(c.total)}</td>
                      <td className="py-1 pr-3">{c.sources.map((s) => sourceLabel(s.source)).join(", ")}</td>
                      <td className="py-1 text-ink-soft">
                        {c.singleSource
                          ? `Kun én kilde – mangler ${c.missing.map((s) => SOURCE_LABEL[s] ?? s).join(", ")}`
                          : "Flere kilder"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-ink-soft">Analysen er kun et forslag. Kopier eller gem det, du vil bruge.</p>
          </section>
        </>
      )}
    </section>
  );
}

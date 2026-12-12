import type { InteractionSource } from "@/db/schema";

export const ARCHIVE_SOURCE_EMOJI: Record<string, string> = { sms: "📱", opkald: "📞", email: "✉️", sociale_medier: "📘" };
export const ARCHIVE_SOURCE_LABEL: Record<string, string> = {
  sms: "SMS",
  opkald: "Opkald",
  email: "E-mail",
  sociale_medier: "Facebook",
};

export type ArchiveStat = {
  source: InteractionSource;
  years: Record<string, number>;
  firstAt: string;
  lastAt: string;
};

const sum = (years: Record<string, number>) => Object.values(years).reduce((n, v) => n + v, 0);

/** Beskeder og opkald med én ven, år for år – fra de arkiver, der er uploadet i interaktions-arkivet */
export function ArchiveStats({
  stats,
  name,
  note = "Fra de arkiver, du har uploadet. Kun antal og datoer – ikke indholdet.",
  headingClass = "text-xl",
}: {
  stats: ArchiveStat[];
  name: string;
  note?: string;
  headingClass?: string;
}) {
  // En ven kan have flere numre eller adresser i samme kilde – læg dem sammen pr. kilde
  const bySource = new Map<string, { years: Record<string, number>; firstAt: string; lastAt: string }>();
  for (const stat of stats) {
    const acc = bySource.get(stat.source) ?? { years: {}, firstAt: stat.firstAt, lastAt: stat.lastAt };
    for (const [year, count] of Object.entries(stat.years)) acc.years[year] = (acc.years[year] ?? 0) + count;
    if (stat.firstAt < acc.firstAt) acc.firstAt = stat.firstAt;
    if (stat.lastAt > acc.lastAt) acc.lastAt = stat.lastAt;
    bySource.set(stat.source, acc);
  }
  const sources = [...bySource.entries()].sort((a, b) => sum(b[1].years) - sum(a[1].years));
  const years = [...new Set(sources.flatMap(([, s]) => Object.keys(s.years)))].sort().reverse();
  const totalOf = (year: string) => sources.reduce((n, [, s]) => n + (s.years[year] ?? 0), 0);
  const max = Math.max(1, ...years.map(totalOf));

  return (
    <section className="card space-y-4 p-5">
      <div>
        <h2 className={`${headingClass} font-bold`}>Beskeder og opkald</h2>
        <p className="text-sm text-ink-soft">{note}</p>
      </div>
      <ul className="flex flex-wrap gap-3">
        {sources.map(([source, s]) => (
          <li key={source} className="rounded-xl bg-cream px-4 py-2">
            <span className="block text-sm text-ink-soft">
              {ARCHIVE_SOURCE_EMOJI[source] ?? "💬"} {ARCHIVE_SOURCE_LABEL[source] ?? source}
            </span>
            <b className="font-display text-2xl">{sum(s.years).toLocaleString("da-DK")}</b>{" "}
            <span className="text-sm text-ink-soft">
              {s.firstAt.slice(0, 4)}–{s.lastAt.slice(0, 4)}
            </span>
          </li>
        ))}
      </ul>
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Beskeder og opkald med {name} pr. år</caption>
        <thead>
          <tr className="text-ink-soft">
            <th className="py-1 pr-3 font-semibold">År</th>
            {sources.map(([source]) => (
              <th key={source} className="py-1 pr-3 text-right font-semibold">
                {ARCHIVE_SOURCE_EMOJI[source] ?? "💬"} {ARCHIVE_SOURCE_LABEL[source] ?? source}
              </th>
            ))}
            <th className="w-1/2 py-1">
              <span className="sr-only">Søjle</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {years.map((year) => (
            <tr key={year} className="border-t border-ink/10">
              <th scope="row" className="py-1 pr-3 font-bold">
                {year}
              </th>
              {sources.map(([source, s]) => (
                <td key={source} className="py-1 pr-3 text-right tabular-nums">
                  {(s.years[year] ?? 0).toLocaleString("da-DK")}
                </td>
              ))}
              <td className="py-1">
                <span
                  className="block h-2.5 rounded-full bg-ocean"
                  style={{ width: `${Math.max(2, (100 * totalOf(year)) / max)}%` }}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

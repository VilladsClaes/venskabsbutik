"use client";

import { useEffect, useMemo, useState } from "react";

type Koen = "p" | "d" | "u";
type Navn = [navn: string, koen: Koen];

const KOEN_LABEL: Record<Koen, string> = { p: "Pige", d: "Dreng", u: "Unisex" };

// Navneled der går igen i danske og nordiske fornavne. Bruges til at bygge nye forslag.
const FORLED = [
  "Al", "An", "Ast", "Bald", "Bent", "Birg", "Bjørn", "Carl", "Dag", "Ed", "Eiv", "El", "Em",
  "Erik", "Fre", "Ger", "Gud", "Gun", "Hal", "Har", "Hel", "Hen", "Hild", "Ing", "Inge", "Jens",
  "Jør", "Kaj", "Karl", "Kat", "Kjeld", "Knud", "Laur", "Leif", "Line", "Liv", "Mag", "Mal", "Marg",
  "Mar", "Mette", "Mikk", "Mild", "Nanna", "Niels", "Nik", "Ol", "Ole", "Or", "Os", "Poul", "Rag",
  "Ragn", "Randi", "Rik", "Rune", "Sif", "Sig", "Sign", "Sil", "Siv", "Sof", "Sve", "Svend", "Thi",
  "Thor", "Tir", "Tob", "Tor", "Tove", "Ty", "Ulf", "Vald", "Vig", "Vil", "Vill", "Vin", "Æg", "Ås",
];

const EFTERLED = [
  "a", "e", "ia", "ie", "ine", "ika", "ilde", "ita", "ja", "ly", "ne", "ny", "se", "te", "y",
  "ar", "er", "en", "us", "as", "ian", "im", "on", "or", "ald", "art", "fred", "frid", "geir",
  "mund", "vald", "vig", "rin", "rik", "bert", "hard", "lind", "dis", "dora", "ette", "gun",
  "hild", "ka", "la", "na", "ra", "sa", "va", "wen", "bjørn", "bjerg", "sten", "mar", "vej",
];

function pick<T>(arr: T[], n = 1): T[] {
  const copy = [...arr];
  const out: T[] = [];
  while (out.length < n && copy.length) out.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0]);
  return out;
}

function lavForslag(forled?: string, efterled?: string): string[] {
  const out = new Set<string>();
  if (forled && efterled) out.add(forled + efterled);
  let guard = 0;
  while (out.size < 8 && guard++ < 100) {
    const f = forled ?? pick(FORLED)[0];
    const e = efterled ?? pick(EFTERLED)[0];
    out.add(f + e);
  }
  return [...out];
}

export function Navngivning() {
  const [navne, setNavne] = useState<Navn[] | null>(null);
  const [fejl, setFejl] = useState(false);
  const [fane, setFane] = useState<"liste" | "generator">("liste");
  const [soegning, setSoegning] = useState("");
  const [filter, setFilter] = useState<"alle" | Koen>("alle");
  const [visAntal, setVisAntal] = useState(60);
  const [forled, setForled] = useState("");
  const [efterled, setEfterled] = useState("");
  const [forslag, setForslag] = useState<string[]>([]);
  const [kopieret, setKopieret] = useState<string | null>(null);

  useEffect(() => {
    fetch("/data/danske-navne.json")
      .then((r) => {
        if (!r.ok) throw new Error("kunne ikke hente listen");
        return r.json();
      })
      .then((data: Navn[]) => setNavne(data))
      .catch(() => setFejl(true));
  }, []);

  const opslag = useMemo(
    () => (navne ? new Map(navne.map(([n]) => [n.toLocaleLowerCase("da"), n])) : new Map<string, string>()),
    [navne],
  );

  const antal = useMemo(() => {
    const c = { p: 0, d: 0, u: 0 };
    for (const [, k] of navne ?? []) c[k]++;
    return c;
  }, [navne]);

  const fundet = useMemo(() => {
    if (!navne) return [];
    const needle = soegning.trim().toLocaleLowerCase("da");
    return navne.filter(([n, k]) => {
      if (filter !== "alle" && k !== filter) return false;
      if (!needle) return true;
      return n.toLocaleLowerCase("da").includes(needle);
    });
  }, [navne, soegning, filter]);

  function kopier(tekst: string) {
    navigator.clipboard?.writeText(tekst).then(
      () => {
        setKopieret(tekst);
        setTimeout(() => setKopieret((k) => (k === tekst ? null : k)), 1500);
      },
      () => setKopieret(null),
    );
  }

  function generer(f = forled, e = efterled) {
    setForslag(lavForslag(f || undefined, e || undefined));
    setKopieret(null);
  }

  const chip = (active: boolean) =>
    `rounded-full border-[3px] border-ink px-4 py-1.5 font-display font-semibold transition hover:-translate-y-0.5 ${
      active ? "bg-ink text-white" : "bg-white"
    }`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Vælg værktøj">
        <button type="button" role="tab" aria-selected={fane === "liste"} className={chip(fane === "liste")} onClick={() => setFane("liste")}>
          📚 Alle godkendte navne
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={fane === "generator"}
          className={chip(fane === "generator")}
          onClick={() => {
            setFane("generator");
            if (forslag.length === 0) generer();
          }}
        >
          🧩 Navnegenerator
        </button>
      </div>

      {fejl && (
        <div className="card p-6 text-center">
          <p className="text-4xl" aria-hidden="true">😢</p>
          <p className="mt-2 font-display text-xl font-bold">Navnelisten kunne ikke hentes lige nu.</p>
          <p className="text-ink-soft">Prøv at genindlæse siden om lidt.</p>
        </div>
      )}

      {!navne && !fejl && (
        <div className="card p-10 text-center font-semibold" role="status">
          Henter godkendte navne … 📚
        </div>
      )}

      {navne && fane === "liste" && (
        <div className="card p-5 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-3xl font-bold">Alle godkendte fornavne</h2>
              <p className="mt-1 font-semibold text-ink-soft">
                {navne.length.toLocaleString("da-DK")} navne · {antal.p.toLocaleString("da-DK")} pigenavne ·{" "}
                {antal.d.toLocaleString("da-DK")} drengenavne · {antal.u.toLocaleString("da-DK")} unisex
              </p>
            </div>
            <a
              href="https://familieretshuset.dk/emner/navne/navnelister/godkendte-fornavne"
              target="_blank"
              rel="noreferrer"
              className="text-sm font-semibold underline"
            >
              Officielle lister hos Familieretshuset ↗
            </a>
          </div>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrér efter køn">
              {([
                ["alle", "🌈 Alle"],
                ["p", "Pigenavne"],
                ["d", "Drengenavne"],
                ["u", "Unisex"],
              ] as const).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={filter === v}
                  className={chip(filter === v)}
                  onClick={() => {
                    setFilter(v);
                    setVisAntal(60);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="relative sm:ml-auto">
              <span className="sr-only">Søg efter navn</span>
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true">🔎</span>
              <input
                className="input !rounded-full !py-1.5 pl-9 sm:!w-64"
                placeholder="Søg fx “Alma”"
                value={soegning}
                onChange={(e) => {
                  setSoegning(e.target.value);
                  setVisAntal(60);
                }}
              />
            </label>
          </div>

          <p className="mt-4 text-sm font-semibold text-ink-soft" aria-live="polite">
            {fundet.length.toLocaleString("da-DK")} {fundet.length === 1 ? "navn" : "navne"} matcher
            {kopieret ? ` · “${kopieret}” kopieret ✓` : " · klik på et navn for at kopiere"}
          </p>

          {fundet.length === 0 ? (
            <p className="mt-4 font-semibold">Ingen navne matcher. Prøv en anden søgning.</p>
          ) : (
            <>
              <ul className="mt-4 flex flex-wrap gap-2">
                {fundet.slice(0, visAntal).map(([n, k]) => (
                  <li key={n}>
                    <button
                      type="button"
                      onClick={() => kopier(n)}
                      title={`${KOEN_LABEL[k]}navn – klik for at kopiere`}
                      className={`rounded-full border-2 border-ink px-3 py-1 font-semibold transition hover:-translate-y-0.5 ${
                        k === "p" ? "bg-[#ffe5ec]" : k === "d" ? "bg-[#e0f0ff]" : "bg-[#fff3b0]"
                      }`}
                    >
                      {n}
                    </button>
                  </li>
                ))}
              </ul>
              {fundet.length > visAntal && (
                <button type="button" className="btn btn-white mt-5" onClick={() => setVisAntal((v) => v + 120)}>
                  Vis flere ({Math.min(120, fundet.length - visAntal).toLocaleString("da-DK")} mere)
                </button>
              )}
            </>
          )}
        </div>
      )}

      {navne && fane === "generator" && (
        <div className="card p-5 sm:p-6">
          <h2 className="text-3xl font-bold">Navnegenerator 🧩</h2>
          <p className="mt-2 max-w-2xl font-semibold text-ink-soft">
            Sæt et forled og et efterled sammen til et helt nyt navn – eller lad mig blande. Jeg tjekker med det samme,
            om navnet allerede er godkendt i Danmark.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <label className="block">
              <span className="font-display font-bold">Forled</span>
              <select className="input mt-1" value={forled} onChange={(e) => setForled(e.target.value)}>
                <option value="">Vælg forled …</option>
                {FORLED.map((f) => (
                  <option key={f} value={f}>
                    {f}…
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="font-display font-bold">Efterled</span>
              <select className="input mt-1" value={efterled} onChange={(e) => setEfterled(e.target.value)}>
                <option value="">Vælg efterled …</option>
                {EFTERLED.map((e) => (
                  <option key={e} value={e}>
                    …{e}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="btn btn-coral" onClick={() => generer()}>
              Bland navne 🎲
            </button>
          </div>
          {(forled || efterled) && (
            <button
              type="button"
              className="mt-2 text-sm font-semibold underline"
              onClick={() => {
                setForled("");
                setEfterled("");
                generer("", "");
              }}
            >
              Ryd valg og bland frit
            </button>
          )}

          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {forslag.map((n) => {
              const godkendt = opslag.has(n.toLocaleLowerCase("da"));
              return (
                <li key={n}>
                  <button
                    type="button"
                    onClick={() => kopier(n)}
                    className="w-full rounded-2xl border-[3px] border-ink bg-white p-4 text-left transition hover:-translate-y-0.5 hover:bg-[#fff3b0]"
                  >
                    <span className="block font-display text-2xl font-bold">
                      {n} {kopieret === n && "✓"}
                    </span>
                    <span className={`mt-1 block text-sm font-semibold ${godkendt ? "text-green-700" : "text-ink-soft"}`}>
                      {godkendt ? "✅ Godkendt fornavn" : "✨ Ny idé – ikke på listen"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {forslag.length === 0 && <p className="mt-5 font-semibold">Klik på “Bland navne” for at få forslag.</p>}
        </div>
      )}

      <p className="text-sm text-ink-soft">
        Listen er min egen udgave af de danske godkendte fornavne (hentet fra Familieretshuset, december 2026). Det er
        ikke Familieretshusets officielle liste – slå altid det endelige navn op hos{" "}
        <a
          href="https://familieretshuset.dk/emner/navne/navnelister/godkendte-fornavne"
          target="_blank"
          rel="noreferrer"
          className="font-semibold underline"
        >
          Familieretshuset
        </a>
        .
      </p>
    </div>
  );
}

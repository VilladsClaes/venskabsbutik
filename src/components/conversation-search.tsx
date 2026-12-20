"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { searchAllConversations } from "@/app/admin/archive-actions";

const EMOJI: Record<string, string> = { sms: "📱", email: "✉️", sociale_medier: "📘" };
const LABEL: Record<string, string> = { sms: "SMS", email: "E-mail", sociale_medier: "Facebook" };
const dateFormat = new Intl.DateTimeFormat("da-DK", { dateStyle: "medium", timeStyle: "short" });

type Match = { customerId: number; name: string; source: string; at: number; out: boolean; text: string };

/** Intern søgning i alle gemte samtaler. Teksterne dekrypteres først, når der søges. */
export function ConversationSearch() {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ total: number; people: number; matches: Match[] } | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const q = query.trim();
    if (q.length < 2) {
      setError("Skriv mindst 2 tegn at søge efter.");
      return;
    }
    startTransition(async () => {
      try {
        const res = await searchAllConversations(q);
        if (!res.ok) {
          setError(res.error);
          setResult(null);
          return;
        }
        setResult({ total: res.total, people: res.people, matches: res.matches });
      } catch {
        setError("Søgningen kunne ikke gennemføres. Prøv igen.");
      }
    });
  }

  return (
    <section className="card space-y-4 p-5">
      <div>
        <h2 className="text-xl font-bold">🔎 Søg i alle samtaler</h2>
        <p className="text-sm text-ink-soft">
          Søg på tværs af alle venners gemte beskeder. Teksterne dekrypteres først, når du trykker Søg.
        </p>
      </div>
      <form onSubmit={search} className="flex flex-wrap items-end gap-2">
        <label className="min-w-56 flex-1 text-sm font-bold">
          Ord eller sætning
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="input mt-1"
            placeholder="Fx Skagen, kaffe eller en joke"
          />
        </label>
        <button className="btn btn-sun !py-1.5 text-sm" disabled={pending}>
          {pending ? "Søger …" : "Søg"}
        </button>
      </form>
      {error && (
        <p className="text-sm font-semibold text-coral" role="alert">
          {error}
        </p>
      )}
      {result && (
        <>
          <p className="text-sm text-ink-soft" role="status">
            {result.total === 0
              ? "Ingen beskeder matcher søgningen."
              : `${result.total.toLocaleString("da-DK")} træffere hos ${result.people.toLocaleString("da-DK")} venner` +
                (result.total > result.matches.length
                  ? ` – viser de nyeste ${result.matches.length.toLocaleString("da-DK")}`
                  : "")}
          </p>
          {result.matches.length > 0 && (
            <ol className="max-h-[36rem] space-y-2 overflow-auto rounded-xl bg-cream p-3">
              {result.matches.map((m, i) => (
                <li key={`${m.customerId}-${m.at}-${i}`} className="rounded-xl bg-white p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-soft">
                    <span>
                      <Link href={`/admin/kunder/${m.customerId}`} className="font-bold text-ink underline">
                        {m.name}
                      </Link>{" "}
                      · {EMOJI[m.source] ?? "💬"} {LABEL[m.source] ?? m.source} · {dateFormat.format(new Date(m.at))}
                    </span>
                    <span>{m.out ? "Villads" : m.name.split(" ")[0] || m.name}</span>
                  </div>
                  <p className="mt-1 whitespace-pre-line break-words">{m.text}</p>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}

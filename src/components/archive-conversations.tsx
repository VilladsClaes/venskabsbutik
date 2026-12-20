"use client";

import { useMemo, useState } from "react";
import type { InteractionSource } from "@/db/schema";
import type { StoredMessage } from "@/lib/archive-parse";

export type Conversation = {
  source: InteractionSource;
  handle: string;
  messageCount: number;
  messages: StoredMessage[];
};

const LABEL: Record<string, { emoji: string; name: string }> = {
  sms: { emoji: "📱", name: "SMS" },
  email: { emoji: "✉️", name: "E-mail" },
  sociale_medier: { emoji: "📘", name: "Facebook" },
};

const PAGE = 200;
const dateFormat = new Intl.DateTimeFormat("da-DK", { dateStyle: "short", timeStyle: "short" });

/** Viser de gemte beskedtekster fra arkiverne – med søgning, så man hurtigt finder gode historier */
export function ArchiveConversations({
  name,
  conversations,
  intro = "Beskedteksterne fra arkiverne ligger krypteret i databasen.",
  headingClass = "text-xl",
}: {
  name: string;
  conversations: Conversation[];
  intro?: string;
  headingClass?: string;
}) {
  // En ven kan have flere numre eller adresser i samme kilde – de vises som én samtale pr. kilde
  const grouped = useMemo(() => {
    const map = new Map<InteractionSource, { source: InteractionSource; messageCount: number; messages: StoredMessage[] }>();
    for (const c of conversations) {
      const g = map.get(c.source) ?? { source: c.source, messageCount: 0, messages: [] };
      g.messageCount += c.messageCount;
      g.messages.push(...c.messages);
      map.set(c.source, g);
    }
    return [...map.values()].sort((a, b) => b.messageCount - a.messageCount);
  }, [conversations]);
  const [source, setSource] = useState(grouped[0]?.source ?? "");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState(false);
  const current = grouped.find((c) => c.source === source) ?? grouped[0];
  const all = useMemo(() => [...(current?.messages ?? [])].sort((a, b) => b.at - a.at), [current]);
  const q = query.trim().toLowerCase();
  const filtered = q ? all.filter((m) => m.text.toLowerCase().includes(q)) : all;
  const shown = filtered.slice(0, limit);
  const nameLabel = name.split(" ")[0] || name;

  function download() {
    if (!current) return;
    const lines = [...(current.messages ?? [])]
      .sort((a, b) => a.at - b.at)
      .map((m) => `[${dateFormat.format(new Date(m.at))}] ${m.out ? "Villads" : nameLabel}: ${m.text || "(vedhæftning)"}`);
    const blob = new Blob([`${lines.join("\n")}\n`], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `samtale-${name.toLowerCase().replace(/[^a-z0-9æøå]+/gi, "-").replace(/^-|-$/g, "")}-${current.source}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const total = grouped.reduce((n, c) => n + c.messageCount, 0);

  return (
    <section className="card space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className={`${headingClass} font-bold`}>💬 Samtaler</h2>
          <p className="text-sm text-ink-soft">{intro}</p>
        </div>
        {current && current.messages.length > 0 && (
          <button type="button" className="btn btn-white !py-1.5 text-sm" onClick={download}>
            ⬇ Hent som tekst
          </button>
        )}
      </div>

      {grouped.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {grouped.map((c) => (
            <button
              key={c.source}
              type="button"
              onClick={() => {
                setSource(c.source);
                setQuery("");
                setLimit(PAGE);
              }}
              className={`rounded-full border-2 border-ink px-3 py-1 text-sm font-semibold ${
                c.source === current?.source ? "bg-sun" : "bg-white hover:bg-cream"
              }`}
            >
              {LABEL[c.source]?.emoji ?? "💬"} {LABEL[c.source]?.name ?? c.source} (
              {c.messageCount.toLocaleString("da-DK")})
            </button>
          ))}
        </div>
      )}

      {!current || total === 0 ? (
        <p className="text-ink-soft">Ingen samtaler gemt endnu. Upload et arkiv med beskeder for at få dem her.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <label className="min-w-56 flex-1 text-sm font-bold">
              Søg i teksten
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setLimit(PAGE);
                }}
                className="input mt-1"
                placeholder="Fx et navn, et sted eller en joke"
              />
            </label>
            <button
              type="button"
              className="btn btn-white !py-1.5 self-end text-sm"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
            >
              {open ? "Skjul samtaler" : "Vis samtaler"}
            </button>
          </div>
          <p className="text-sm text-ink-soft" role="status">
            {q
              ? `${filtered.length.toLocaleString("da-DK")} beskeder matcher`
              : `${all.length.toLocaleString("da-DK")} beskeder fra ${LABEL[current.source]?.name ?? current.source}`}
            {open && shown.length < filtered.length &&
              ` – viser de nyeste ${shown.length.toLocaleString("da-DK")}`}
          </p>
          {open && (
            <>
              {shown.length === 0 ? (
                <p className="text-ink-soft">{q ? "Ingen beskeder matcher søgningen." : "Ingen beskeder i samtalen."}</p>
              ) : (
                <ol className="max-h-[36rem] space-y-2 overflow-auto rounded-xl bg-cream p-3">
                  {shown.map((m, i) => (
                    <li
                      key={`${m.at}-${i}`}
                      className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.out ? "ml-auto bg-sun/60" : "bg-white"}`}
                    >
                      <p className="text-xs text-ink-soft">
                        <b>{m.out ? "Villads" : nameLabel}</b> · {dateFormat.format(new Date(m.at))}
                      </p>
                      <p className="whitespace-pre-line break-words">{m.text || "📎 Vedhæftning eller billede"}</p>
                    </li>
                  ))}
                </ol>
              )}
              {shown.length < filtered.length && (
                <button type="button" className="btn btn-white" onClick={() => setLimit((n) => n + PAGE)}>
                  Vis flere ({(filtered.length - shown.length).toLocaleString("da-DK")} tilbage)
                </button>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

"use client";

import { useActionState } from "react";
import { submitProofMemory, type ProofMemoryState } from "@/app/(shop)/vores-venskab/[token]/actions";
import { INTERACTION_INFO } from "@/lib/life-archive";

/** Vennen skriver et minde ind i interaktionerne; Villads vurderer det i Livets væv */
export function ProofMemoryForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<ProofMemoryState, FormData>(submitProofMemory.bind(null, token), {});

  if (state.ok)
    return (
      <div className="rounded-2xl border-[3px] border-ink bg-mint/50 p-4">
        <p className="font-bold">Tak! Dit minde ligger nu til vurdering i Livets væv. 🧶</p>
        <p className="mt-1 text-sm">Når jeg godkender det, rykker du et trin ned ad stigen – og prisen falder.</p>
      </div>
    );

  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-bold">
          Hvornår skete det?
          <input name="date" required maxLength={10} className="input mt-1" placeholder="2004, 2004-06 el. 2004-06-21" />
        </label>
        <label className="block text-sm font-bold">
          Hvad var det?
          <select name="kind" defaultValue="oplevelse" className="input mt-1">
            {Object.entries(INTERACTION_INFO).map(([kind, info]) => (
              <option key={kind} value={kind}>
                {info.emoji} {info.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-sm font-bold">
        Overskrift
        <input name="title" required maxLength={200} className="input mt-1" placeholder="Fx “Natten i shelteren ved Skarresø”" />
      </label>
      <label className="block text-sm font-bold">
        Fortæl om mindet
        <textarea
          name="body"
          required
          maxLength={5000}
          className="input mt-1 min-h-24"
          placeholder="Hvad skete der? Hvorfor betyder det noget for vores venskab?"
        />
      </label>
      <p className="text-xs text-ink-soft">Datoen behøver ikke være præcis – år eller måned er fint.</p>
      {state.error && (
        <p className="font-bold text-coral" role="alert">
          {state.error}
        </p>
      )}
      <button className="btn btn-sun" disabled={pending}>
        {pending ? "Sender…" : "Send minde til vurdering"}
      </button>
    </form>
  );
}

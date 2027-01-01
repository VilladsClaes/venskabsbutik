"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { subscribeFriendship, type SubscriptionState } from "@/app/actions";
import type { FriendType } from "@/db/schema";
import {
  FRIEND_TYPE_INFO,
  FRIEND_TYPE_ORDER,
  formatDuration,
  formatMonthly,
  maxTierIndexForMonths,
  monthsBetween,
  TIERS,
  tierForProofs,
  type SubscriptionMethod,
} from "@/lib/subscription";

const METHOD_LABEL: Record<SubscriptionMethod, string> = {
  bank: "🏦 Fast overførsel fra netbank",
  mobilepay: "💙 MobilePay hver måned",
  paypal: "🅿️ PayPal",
  buymeacoffee: "☕ Buy Me a Coffee",
};

const toInput = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function FriendshipSubscription({ methods }: { methods: SubscriptionMethod[] }) {
  const [today] = useState(() => new Date());
  const [friendType, setFriendType] = useState<FriendType>("naer_ven");
  const [since, setSince] = useState(() => toInput(today));
  const [state, action, pending] = useActionState<SubscriptionState, FormData>(subscribeFriendship, {});

  const sinceDate = /^\d{4}-\d{2}-\d{2}$/.test(since) ? new Date(`${since}T12:00:00`) : today;
  const valid = !Number.isNaN(sinceDate.getTime()) && sinceDate <= today;
  const months = valid ? monthsBetween(sinceDate, today) : 0;
  const maxTier = TIERS[maxTierIndexForMonths(months)];
  // Nye abonnenter starter altid på trin 1; hvert godkendt minde giver et trin ned
  const tier = tierForProofs(sinceDate, 0, today);
  const typeInfo = FRIEND_TYPE_INFO[friendType];

  if (state.ok)
    return (
      <div className="card animate-pop-in bg-mint p-8 text-center">
        <p className="text-6xl" aria-hidden="true">
          🥳
        </p>
        <p className="mt-2 font-display text-3xl font-bold">Velkommen som abonnent!</p>
        <p className="mt-2 text-lg">
          Du er her som <strong>{typeInfo.emoji} {typeInfo.label}</strong> og starter på trinnet{" "}
          <strong>{state.tierName}</strong> til <strong>{formatMonthly(state.price ?? 0)}</strong> om måneden.
        </p>
        <p className="mt-2">
          Med abonnementet kan du selv tilføje minder til vores fælles venskabstidslinje – og hvert godkendt minde giver
          et trin ned ad stigen. Første gang du åbner din personlige side, vælger du din egen pinkode eller et
          kodeord.
        </p>
        {state.pagePath ? (
          <Link href={state.pagePath} className="btn btn-sun mt-4">
            Åbn min side
          </Link>
        ) : state.sentByEmail ? (
          <p className="mt-3 rounded-2xl bg-white/80 p-3 text-sm font-semibold">
            ✉️ Vi har sendt linket til din personlige venneside på mail, så kun du kan åbne den og sætte din kode.
          </p>
        ) : null}
      </div>
    );

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
      <div className="card space-y-4 bg-sun p-6">
        <fieldset>
          <legend className="font-display text-xl font-bold">Hvem er du i mit liv?</legend>
          <div className="mt-2 grid gap-2">
            {FRIEND_TYPE_ORDER.map((t) => {
              const info = FRIEND_TYPE_INFO[t];
              return (
                <label
                  key={t}
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border-[3px] border-ink px-3 py-2 ${
                    friendType === t ? "bg-white" : "bg-white/50"
                  }`}
                >
                  <input
                    type="radio"
                    name="friendTypeChoice"
                    checked={friendType === t}
                    onChange={() => setFriendType(t)}
                    className="mt-1"
                  />
                  <span>
                    <span className="font-bold">
                      {info.emoji} {info.label}
                    </span>
                    <span className="block text-sm text-ink-soft">{info.tagline}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <label className="block">
          <span className="font-display text-xl font-bold">Hvor længe har du kendt mig?</span>
          <input
            type="date"
            className="input mt-2"
            value={since}
            max={toInput(today)}
            min="1900-01-01"
            onChange={(e) => setSince(e.target.value)}
          />
          <span className="mt-1 block text-sm">
            Vi er blevet ældre – skriv gerne langt tilbage. Datoen sætter loftet for, hvor langt ned du kan komme.
          </span>
        </label>
        <div className="rounded-2xl border-[3px] border-ink bg-white p-4">
          <p className="text-sm font-bold uppercase tracking-wide text-ink-soft">Din pris ved start</p>
          <p className="font-display text-5xl font-bold">
            {formatMonthly(tier.price)}
            <span className="text-xl"> / md.</span>
          </p>
          <p className="mt-1 font-semibold">
            {tier.emoji} {tier.name} · trin 1
          </p>
          <p className="mt-1 text-sm">
            Du er her som {typeInfo.emoji} {typeInfo.label}.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-2xl bg-white/70 p-3">
            <dt className="font-bold">Kendt i</dt>
            <dd className="font-display text-lg">{months ? formatDuration(months) : "under en måned"}</dd>
          </div>
          <div className="rounded-2xl bg-white/70 p-3">
            <dt className="font-bold">Højeste trin for dig</dt>
            <dd className="font-display text-lg">
              {maxTier.year === 1 ? "Kun trin 1 endnu" : `${maxTier.emoji} ${maxTier.name}`}
            </dd>
          </div>
          <div className="rounded-2xl bg-white/70 p-3 sm:col-span-2">
            <dt className="font-bold">Sådan falder prisen</dt>
            <dd className="text-base">
              Hvert trin ned kræver ét minde, der beviser venskabet, og som jeg godkender i Livets væv. Du skriver
              mindet på din egen side, når abonnementet er oprettet.
            </dd>
          </div>
        </dl>
      </div>

      <form action={action} className="card space-y-4 p-6">
        <input type="hidden" name="friendType" value={friendType} />
        <input type="hidden" name="friendsSince" value={since} />
        <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
        <p className="font-display text-2xl font-bold">Tegn abonnement ✍️</p>
        <label className="block">
          <span className="text-sm font-bold">Dit navn</span>
          <input name="name" required maxLength={80} className="input mt-1" autoComplete="name" />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-bold">E-mail</span>
            <input name="email" type="email" required maxLength={120} className="input mt-1" autoComplete="email" />
          </label>
          <label className="block">
            <span className="text-sm font-bold">Telefon (valgfrit)</span>
            <input name="phone" type="tel" maxLength={20} className="input mt-1" autoComplete="tel" />
          </label>
        </div>
        <fieldset>
          <legend className="text-sm font-bold">Sådan betaler jeg</legend>
          <div className="mt-1 grid gap-2">
            {methods.map((m, i) => (
              <label key={m} className="flex items-center gap-3 rounded-2xl border-[3px] border-ink px-3 py-2">
                <input type="radio" name="method" value={m} defaultChecked={i === 0} required />
                <span className="font-semibold">{METHOD_LABEL[m]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="block">
          <span className="text-sm font-bold">Noget jeg skal vide? (valgfrit)</span>
          <textarea name="note" maxLength={500} className="input mt-1 min-h-20" placeholder="Fx: Jeg er allergisk over for uopfordrede råd" />
        </label>
        {state.error && <p className="font-bold text-coral" role="alert">{state.error}</p>}
        <button className="btn btn-coral w-full justify-center text-lg" disabled={pending || !valid}>
          {pending ? "Et øjeblik…" : `Start abonnement til ${formatMonthly(tier.price)}/md.`}
        </button>
        <p className="text-xs text-ink-soft">
          Din egen personlige venneside oprettes med det samme (beskyttet af en pinkode eller et kodeord, du vælger
          første gang). Der kan du se dine køb, vores fælles tidslinje og tilføje minder.
        </p>
        <p className="text-xs text-ink-soft">
          Ingen binding. Du kan opsige, når du vil – men så starter du forfra på 79 kr., hvis du fortryder.
        </p>
      </form>
    </div>
  );
}

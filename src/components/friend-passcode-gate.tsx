"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import {
  setupFriendPasscode,
  unlockFriendPage,
  type PasscodeActionState,
} from "@/app/(shop)/vores-venskab/[token]/actions";

export function FriendPasscodeGate({
  token,
  firstName,
  emoji,
  hasPasscode,
  contactEmail,
  year,
}: {
  token: string;
  firstName: string;
  emoji: string;
  hasPasscode: boolean;
  contactEmail: string;
  year?: number;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState<PasscodeActionState, FormData>(
    (hasPasscode ? unlockFriendPage : setupFriendPasscode).bind(null, token),
    {},
  );

  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state.ok, router]);

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="card space-y-5 p-6 sm:p-8">
        <header className="space-y-2 text-center">
          <p className="text-5xl" aria-hidden="true">
            {hasPasscode ? "🔒" : emoji}
          </p>
          <h1 className="text-3xl font-bold">
            {hasPasscode
              ? year
                ? `Lås vores ${year} op`
                : `Hej igen, ${firstName}`
              : `Velkommen, ${firstName}!`}
          </h1>
          <p className="text-ink-soft">
            {hasPasscode
              ? "Indtast din pinkode eller dit kodeord for at se vores fælles venskabstidslinje."
              : year
                ? `Vælg en personlig pinkode (mindst 4 cifre) eller et kodeord, så kun du kan åbne vores ${year} og din side fremover.`
                : "Det her er din personlige venneside med mig. Vælg en pinkode (mindst 4 cifre) eller et kodeord første gang, så kun du har adgang til vores fælles tidslinje."}
          </p>
        </header>

        <form action={action} className="space-y-4">
          <label className="block text-sm font-bold">
            {hasPasscode ? "Din pinkode eller dit kodeord" : "Vælg pinkode eller kodeord"}
            <input
              name="passcode"
              type="password"
              required
              minLength={hasPasscode ? 1 : 4}
              maxLength={128}
              autoComplete={hasPasscode ? "current-password" : "new-password"}
              className="input mt-1"
              placeholder={hasPasscode ? "••••••••" : "Mindst 4 tegn"}
            />
          </label>

          {!hasPasscode && (
            <label className="block text-sm font-bold">
              Gentag pinkode eller kodeord
              <input
                name="confirm"
                type="password"
                required
                minLength={4}
                maxLength={128}
                autoComplete="new-password"
                className="input mt-1"
                placeholder="Skriv den igen"
              />
            </label>
          )}

          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" name="remember" defaultChecked className="h-4 w-4 accent-coral" />
            Husk mig på denne enhed i 30 dage
          </label>

          {state.error && (
            <p className="font-bold text-coral" role="alert">
              {state.error}
            </p>
          )}

          <button className="btn btn-coral w-full justify-center" disabled={pending}>
            {pending
              ? "Tjekker…"
              : hasPasscode
                ? "Åbn min side 🔓"
                : "Gem kode og åbn vores tidslinje 🔓"}
          </button>
        </form>

        {hasPasscode ? (
          <p className="text-center text-xs text-ink-soft">
            Glemt koden? Skriv til{" "}
            <a
              className="font-bold underline"
              href={`mailto:${contactEmail}?subject=${encodeURIComponent("Nulstil kode til min venneside")}`}
            >
              {contactEmail}
            </a>
            , så nulstiller jeg den, så du kan vælge en ny.
          </p>
        ) : (
          <p className="text-center text-xs text-ink-soft">
            Koden gemmes sikkert og krypteret som en hash. Jeg kan ikke se den – kun nulstille den, hvis du glemmer den.
          </p>
        )}
      </div>
    </div>
  );
}

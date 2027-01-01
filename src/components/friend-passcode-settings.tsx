"use client";

import { useRouter } from "next/navigation";
import { useActionState, useTransition } from "react";
import {
  changeFriendPasscode,
  lockFriendPage,
  type PasscodeActionState,
} from "@/app/(shop)/vores-venskab/[token]/actions";

export function LockFriendPageButton({ token, className = "btn btn-white !px-3 !py-1.5 text-sm" }: { token: string; className?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      className={className}
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          await lockFriendPage(token);
          router.refresh();
        });
      }}
    >
      {pending ? "Låser…" : "🔒 Lås side"}
    </button>
  );
}

export function FriendPasscodeSettings({ token }: { token: string }) {
  const [state, action, pending] = useActionState<PasscodeActionState, FormData>(
    changeFriendPasscode.bind(null, token),
    {},
  );

  return (
    <div className="space-y-3 border-t-2 border-ink/10 pt-4">
      <div className="flex flex-wrap items-center gap-3">
        <LockFriendPageButton token={token} />
      </div>
      <details className="rounded-2xl border-2 border-ink/15 bg-white p-4">
        <summary className="cursor-pointer font-bold">🔑 Skift pinkode eller kodeord</summary>
        <form action={action} className="mt-3 space-y-3">
          <label className="block text-sm font-bold">
            Nuværende kode
            <input
              name="currentPasscode"
              type="password"
              required
              autoComplete="current-password"
              className="input mt-1"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-bold">
              Ny pinkode eller kodeord
              <input
                name="newPasscode"
                type="password"
                required
                minLength={4}
                maxLength={128}
                autoComplete="new-password"
                className="input mt-1"
                placeholder="Mindst 4 tegn"
              />
            </label>
            <label className="block text-sm font-bold">
              Gentag ny kode
              <input
                name="confirm"
                type="password"
                required
                minLength={4}
                maxLength={128}
                autoComplete="new-password"
                className="input mt-1"
              />
            </label>
          </div>
          {state.error && (
            <p className="text-sm font-bold text-coral" role="alert">
              {state.error}
            </p>
          )}
          {state.ok && (
            <p className="text-sm font-bold text-ink" role="status">
              ✅ Din kode er opdateret! Andre enheder skal nu logge ind igen.
            </p>
          )}
          <button className="btn btn-sun" disabled={pending}>
            {pending ? "Gemmer…" : "Gem ny kode"}
          </button>
        </form>
      </details>
    </div>
  );
}

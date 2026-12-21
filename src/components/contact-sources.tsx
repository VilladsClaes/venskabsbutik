"use client";

import { useState, useTransition } from "react";
import { disconnectGoogleContacts, fetchGoogleContactsAction } from "@/app/admin/contact-import-actions";
import { MAX_CONTACTS, type ImportContact } from "@/lib/contact-import";
import { parseFacebookFriends } from "@/lib/archive-parse";

/** Viser links i en besked som klikbare links. */
function WithLinks({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <>
      {parts.map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a key={i} href={part} target="_blank" rel="noreferrer" className="break-all underline">
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}

export function ContactSources({
  google,
  disabled,
  onReview,
  onChange,
}: {
  google: { configured: boolean; email: string | null; lastError: string | null };
  disabled: boolean;
  onReview: (contacts: ImportContact[]) => void;
  onChange: () => void;
}) {
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function fetchGoogle() {
    onChange();
    setMessage("");
    startTransition(async () => {
      try {
        const result = await fetchGoogleContactsAction();
        if (!result.ok) {
          setMessage(result.error);
          return;
        }
        if (!result.contacts.length) {
          setMessage("Google havde ingen kontakter med et navn. Tilføj kontakter i Google Contacts, og prøv igen.");
          return;
        }
        setMessage(
          `Hentede ${result.contacts.length} af ${result.total} kontakter.` +
            (result.truncated ? ` Vælg dem, du vil oprette, og kør igen for resten.` : ""),
        );
        onReview(result.contacts);
      } catch {
        setMessage("Kunne ikke hente kontakterne fra Google. Prøv igen.");
      }
    });
  }

  async function loadFacebook(file: File | undefined) {
    onChange();
    setMessage("");
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setMessage("Filen er for stor (maks. 20 MB).");
      return;
    }
    try {
      const contacts = parseFacebookFriends(await file.text());
      if (!contacts.length) {
        setMessage("Fandt ingen navne i filen. Vælg friends.json fra Facebook-eksporten.");
        return;
      }
      const kept = contacts.slice(0, MAX_CONTACTS);
      setMessage(
        `Fandt ${contacts.length} venner på Facebook.` +
          (contacts.length > kept.length ? ` De første ${kept.length} bliver vist – kør igen for resten.` : ""),
      );
      onReview(kept);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Filen kunne ikke læses.");
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="space-y-3 rounded-2xl bg-cream p-4">
        <h2 className="font-bold">📇 Google Contacts (Gmail)</h2>
        {google.email ? (
          <>
            <p className="text-sm">
              Tilsluttet som <b>{google.email}</b>. Vi henter både dine gemte kontakter og de personer, Google selv har
              gemt fra din mailkorrespondance. Du vælger selv, hvem der bliver oprettet bagefter.
            </p>
            {google.lastError && (
              <p className="text-sm font-bold text-coral">
                <WithLinks text={google.lastError} />
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-sun !py-1.5 text-sm" disabled={disabled || pending} onClick={fetchGoogle}>
                {pending ? "Henter …" : "Hent venneliste"}
              </button>
              <a href="/api/kontakter/google/connect" className="btn btn-white !py-1.5 text-sm">
                Tilslut igen
              </a>
              <form action={disconnectGoogleContacts}>
                <button className="btn btn-white !py-1.5 text-sm">Afbryd</button>
              </form>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm">
              Giv butikken læseadgang til dine kontakter. Adgangen kan altid fjernes igen i din Google-konto.
            </p>
            {google.configured ? (
              <a href="/api/kontakter/google/connect" className="btn btn-sun !py-1.5 text-sm">
                Tilslut Google
              </a>
            ) : (
              <p className="text-sm font-semibold">
                Mangler GOOGLE_CLIENT_ID og GOOGLE_CLIENT_SECRET. Brug samme Google-app som kalenderen, og føj
                omdirigerings-URI&apos;en <code className="break-all">/api/kontakter/google/callback</code> til den.
              </p>
            )}
          </>
        )}
      </section>

      <section className="space-y-3 rounded-2xl bg-cream p-4">
        <h2 className="font-bold">📘 Facebook</h2>
        <p className="text-sm">
          Facebook deler ikke længere vennelister med andre apps. Hent i stedet din dataeksport:{" "}
          <b>Indstillinger → Dine Facebook-oplysninger → Download oplysninger</b>, vælg “Friends and followers”, og upload{" "}
          <code>friends.json</code> her.
        </p>
        <label className="block font-semibold" htmlFor="facebook-friends">
          Upload friends.json
        </label>
        <input
          id="facebook-friends"
          type="file"
          accept=".json,application/json"
          disabled={disabled || pending}
          onChange={(event) => void loadFacebook(event.target.files?.[0])}
        />
      </section>

      {message && (
        <p role="status" className="lg:col-span-2">
          <WithLinks text={message} />
        </p>
      )}
    </div>
  );
}

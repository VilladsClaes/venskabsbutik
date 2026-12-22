"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { importContacts, previewContacts } from "@/app/admin/contact-import-actions";
import { parseContactLines, type ImportContact } from "@/lib/contact-import";
import { ContactCsvInput } from "./contact-csv";
import { ContactSources } from "./contact-sources";

type Preview = Awaited<ReturnType<typeof previewContacts>>;

export function ContactImport({
  google,
}: {
  google: { configured: boolean; email: string | null; lastError: string | null };
}) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const previewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (preview) previewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [preview]);

  function clearPreview() {
    setMessage("");
    setPreview(null);
    setSelected([]);
  }

  function reviewContacts(contacts: ImportContact[]) {
    clearPreview();
    startTransition(async () => {
      try {
        setPreview(await previewContacts(contacts));
      } catch {
        setMessage("Forhåndsvisningen mislykkedes. Prøv igen.");
      }
    });
  }

  function review() {
    clearPreview();
    let contacts: ImportContact[];
    try {
      contacts = parseContactLines(text);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Listen kunne ikke læses.");
      return;
    }
    reviewContacts(contacts);
  }

  const selectable = preview
    ? preview.flatMap(({ existing, batch }, index) => (existing.length > 0 || batch.length > 0 ? [] : [index]))
    : [];
  const allSelected = selectable.length > 0 && selectable.every((index) => selected.includes(index));

  function submit() {
    if (!preview || !selected.length) return;
    startTransition(async () => {
      try {
        const result = await importContacts(selected.map((index) => preview[index].contact));
        if (!result.ok) {
          setMessage(result.error);
          setPreview(null);
          setSelected([]);
          return;
        }
        setMessage(`${result.count} venner blev oprettet.`);
        setText("");
        setPreview(null);
        setSelected([]);
      } catch {
        setMessage("Importen mislykkedes. Ingen bekræftelse blev modtaget; kontrollér venne-arkivet før et nyt forsøg.");
      }
    });
  }

  return (
    <div className="space-y-4">
      <ContactSources google={google} disabled={pending} onReview={reviewContacts} onChange={clearPreview} />
      {message && <p role="status">{message}</p>}
      {preview && (
        <div ref={previewRef} className="scroll-mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1">Vælg de personer, der skal oprettes. Mulige dubletter kan ikke vælges; kontrollér dem manuelt.</p>
            <button type="button" className="btn btn-sun" disabled={pending || !selectable.length}
              onClick={() => setSelected(allSelected ? [] : selectable)}>
              {allSelected ? "Fravælg alle" : "Vælg alle"}
            </button>
          </div>
          <ul className="space-y-2">
            {preview.map(({ contact, existing, batch }, index) => {
              const blocked = existing.length > 0 || batch.length > 0;
              return (
                <li key={index} className="rounded-xl border border-ink p-3">
                  <label className="flex items-start gap-2">
                    <input type="checkbox" disabled={blocked || pending} checked={selected.includes(index)}
                      onChange={(event) => setSelected(event.target.checked ? [...selected, index] : selected.filter((i) => i !== index))} />
                    <span><strong>{contact.name}</strong> · {contact.email || "ingen e-mail"} · {contact.phone || "intet telefonnummer"}
                      {existing.length > 0 && <span className="block">Muligt match i arkivet: {existing.join(", ")}</span>}
                      {batch.length > 0 && <span className="block">Muligt match i listen: {batch.join(", ")}</span>}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <button type="button" className="btn btn-sun" disabled={pending || !selected.length} onClick={submit}>
            Opret {selected.length} valgte venner
          </button>
        </div>
      )}
      <hr />
      <ContactCsvInput disabled={pending} onReview={reviewContacts} onChange={clearPreview} />
      <hr />
      <h2 className="font-bold">Eller indsæt en klargjort liste</h2>
      <label className="block font-semibold" htmlFor="contacts">Kontakter (én linje pr. person)</label>
      <p className="text-sm">Adskil navn, e-mail og telefon med tabulator. E-mail og telefon kan være tomme. Maks. 200 linjer.</p>
      <textarea id="contacts" className="input min-h-48 w-full" value={text} disabled={pending}
        onChange={(event) => { setText(event.target.value); setPreview(null); setSelected([]); setMessage(""); }} />
      <button type="button" className="btn btn-sun" disabled={pending} onClick={review}>Gennemgå kontakter</button>
    </div>
  );
}

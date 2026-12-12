"use client";

import { useState, useTransition } from "react";
import { importArchive } from "@/app/admin/archive-actions";
import {
  ARCHIVE_LABEL,
  parseFacebookThreads,
  parseMbox,
  parseSmsXml,
  summarizeMessages,
  type ArchiveKind,
  type PersonSummary,
} from "@/lib/archive-parse";

const MAX_FILE_BYTES = 100 * 1024 * 1024;
const MAX_PEOPLE = 1000;

function detectKind(files: File[]): ArchiveKind | null {
  const ext = (file: File) => file.name.toLowerCase().split(".").pop() ?? "";
  if (files.every((f) => ext(f) === "xml")) return "sms";
  if (files.every((f) => ext(f) === "mbox")) return "email";
  if (files.every((f) => ext(f) === "json")) return "facebook";
  return null;
}

export function ArchiveImport() {
  const [kind, setKind] = useState<ArchiveKind | null>(null);
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [people, setPeople] = useState<PersonSummary[] | null>(null);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function reset() {
    setPeople(null);
    setMessage("");
  }

  async function load(files: FileList | null) {
    reset();
    const list = files ? [...files] : [];
    if (!list.length) return;
    setKind(null);
    setFileNames(list.map((f) => f.name));
    const tooBig = list.find((f) => f.size > MAX_FILE_BYTES);
    if (tooBig) {
      setMessage(`Filen ${tooBig.name} er for stor (maks. 100 MB pr. fil).`);
      return;
    }
    const detected = detectKind(list);
    if (!detected) {
      setMessage("Vælg enten XML-filer (SMS), MBOX-filer (e-mail) eller JSON-filer (Facebook) – ikke blandede typer.");
      return;
    }
    try {
      const texts = await Promise.all(list.map((f) => f.text()));
      let messages;
      if (detected === "sms") messages = texts.flatMap(parseSmsXml);
      else if (detected === "email") messages = texts.flatMap((t) => parseMbox(t));
      else messages = parseFacebookThreads(texts);
      const summary = summarizeMessages(messages);
      if (!summary.length) {
        setMessage(
          detected === "facebook"
            ? "Fandt ingen beskeder i filerne. En venneliste (friends.json) skal uploades under Importér venner i stedet."
            : "Fandt ingen beskeder i filerne. Kontrollér, at du valgte den rigtige eksport.",
        );
        return;
      }
      setKind(detected);
      setPeople(summary);
      setMessage(
        summary.length > MAX_PEOPLE
          ? `Fandt ${summary.length} personer. De ${MAX_PEOPLE} med flest beskeder bliver gemt.`
          : "",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Filerne kunne ikke læses.");
    }
  }

  function save() {
    if (!kind || !people) return;
    startTransition(async () => {
      try {
        const result = await importArchive({
          kind,
          fileName: fileNames.join(", ").slice(0, 200),
          people: people.slice(0, MAX_PEOPLE),
        });
        if (!result.ok) {
          setMessage(result.error);
          return;
        }
        setMessage(
          `${result.messageCount} beskeder fra ${result.personCount} personer blev gemt. ` +
            `${result.created} nye venner blev oprettet, ${result.matched} fandtes i forvejen.`,
        );
        setPeople(null);
        setKind(null);
        setFileNames([]);
      } catch {
        setMessage("Importen mislykkedes. Kontrollér arkivet, og prøv igen.");
      }
    });
  }

  const total = people?.reduce((n, p) => n + p.messageCount, 0) ?? 0;

  return (
    <div className="space-y-4">
      <label htmlFor="archive-files" className="block font-semibold">
        Vælg arkivfiler
      </label>
      <input
        id="archive-files"
        type="file"
        multiple
        accept=".xml,.mbox,.json"
        disabled={pending}
        onChange={(event) => void load(event.target.files)}
      />
      <p className="text-sm">
        SMS: XML fra “SMS Backup &amp; Restore”. E-mail: .mbox fra Google Takeout eller din mailklient. Facebook:
        message_1.json-filerne fra “Dine oplysninger på Facebook”. Filerne læses i browseren; kun antal beskeder, datoer
        og kontaktoplysninger sendes videre.
      </p>

      {people && kind && (
        <div className="space-y-3 rounded-2xl bg-cream p-4">
          <p className="font-bold">
            {ARCHIVE_LABEL[kind]}: {people.length} personer · {total.toLocaleString("da-DK")} beskeder
          </p>
          <ol className="max-h-64 space-y-1 overflow-auto text-sm">
            {people.slice(0, 20).map((p) => (
              <li key={p.handle} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">
                  <b>{p.name}</b> <span className="text-ink-soft">{p.email || p.phone}</span>
                </span>
                <span className="whitespace-nowrap font-semibold">
                  {p.messageCount} · {p.firstAt.slice(0, 4)}–{p.lastAt.slice(0, 4)}
                </span>
              </li>
            ))}
          </ol>
          {people.length > 20 && <p className="text-sm text-ink-soft">… og {people.length - 20} flere.</p>}
          <button type="button" className="btn btn-sun" disabled={pending} onClick={save}>
            {pending ? "Gemmer …" : `Gem ${Math.min(people.length, MAX_PEOPLE)} personer i arkivet`}
          </button>
        </div>
      )}

      {message && <p role="status">{message}</p>}
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { importArchive } from "@/app/admin/archive-actions";
import {
  ARCHIVE_LABEL,
  createCallXmlParser,
  createSmsXmlParser,
  detectXmlKind,
  createSummarizer,
  hasContactName,
  isCallCsv,
  parseCallCsv,
  parseFacebookThreads,
  parseMbox,
  summarizeMessages,
  type ArchiveKind,
  type PersonSummary,
} from "@/lib/archive-parse";

/** E-mail og Facebook læses i ét stykke; SMS-backups læses i bidder og har ingen grænse */
const MAX_FILE_BYTES = 100 * 1024 * 1024;
const MAX_PEOPLE = 1000;

/** Læser SMS- og opkaldsbackups som en strøm, så filer på flere GB ikke skal ligge i hukommelsen */
async function summarizeXmlFiles(
  files: File[],
  kind: "sms" | "calls",
  onProgress: (share: number) => void,
): Promise<PersonSummary[]> {
  const summarizer = createSummarizer();
  const totalBytes = files.reduce((n, f) => n + f.size, 0) || 1;
  let readBytes = 0;
  for (const file of files) {
    const parser = kind === "calls" ? createCallXmlParser() : createSmsXmlParser();
    const decoder = new TextDecoder();
    const reader = file.stream().getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      readBytes += value.byteLength;
      for (const m of parser.push(decoder.decode(value, { stream: true }))) summarizer.add(m);
      onProgress(readBytes / totalBytes);
    }
    for (const m of parser.push(decoder.decode())) summarizer.add(m);
  }
  return summarizer.result();
}

/**
 * Personer med navn fra telefonbogen kommer først. Numre uden navn sendes med, men kobles kun på venner, der
 * allerede har nummeret – de bliver ikke oprettet som nye venner.
 */
function pickPeople(summary: PersonSummary[]): PersonSummary[] {
  const named = summary.filter(hasContactName);
  const unnamed = summary.filter((p) => !hasContactName(p));
  return [...named, ...unnamed].slice(0, MAX_PEOPLE);
}

async function detectKind(files: File[]): Promise<ArchiveKind | null> {
  const ext = (file: File) => file.name.toLowerCase().split(".").pop() ?? "";
  if (files.every((f) => ext(f) === "xml")) {
    // SMS og opkald er begge XML – kig på starten af hver fil for at se, hvilken backup det er
    const kinds = await Promise.all(files.map(async (f) => detectXmlKind(await f.slice(0, 4096).text())));
    const first = kinds[0];
    return first && kinds.every((k) => k === first) ? first : null;
  }
  if (files.every((f) => ext(f) === "csv")) {
    const heads = await Promise.all(files.map((f) => f.slice(0, 1024).text()));
    return heads.every(isCallCsv) ? "calls" : null;
  }
  if (files.every((f) => ext(f) === "mbox")) return "email";
  if (files.every((f) => ext(f) === "json")) return "facebook";
  return null;
}

export function ArchiveImport() {
  const [kind, setKind] = useState<ArchiveKind | null>(null);
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [people, setPeople] = useState<PersonSummary[] | null>(null);
  const [message, setMessage] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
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
    const detected = await detectKind(list);
    if (!detected) {
      setMessage(
        "Vælg enten XML-filer (SMS eller opkald), en opkalds-CSV, MBOX-filer (e-mail) eller JSON-filer (Facebook) – ikke blandede typer.",
      );
      return;
    }
    const isXml = list.every((f) => f.name.toLowerCase().endsWith(".xml"));
    const streamed = isXml && (detected === "sms" || detected === "calls");
    const tooBig = streamed ? undefined : list.find((f) => f.size > MAX_FILE_BYTES);
    if (tooBig) {
      setMessage(`Filen ${tooBig.name} er for stor (maks. 100 MB pr. fil).`);
      return;
    }
    try {
      let summary: PersonSummary[];
      if (streamed) {
        setProgress(0);
        let shown = -1;
        summary = await summarizeXmlFiles(list, detected, (share) => {
          const pct = Math.floor(share * 100);
          if (pct !== shown) {
            shown = pct;
            setProgress(pct);
          }
        });
      } else {
        const texts = await Promise.all(list.map((f) => f.text()));
        const messages =
          detected === "calls"
            ? texts.flatMap(parseCallCsv)
            : detected === "email"
              ? texts.flatMap((t) => parseMbox(t))
              : parseFacebookThreads(texts);
        summary = summarizeMessages(messages);
      }
      if (!summary.length) {
        setMessage(
          detected === "facebook"
            ? "Fandt ingen beskeder i filerne. En venneliste (friends.json) skal uploades under Importér venner i stedet."
            : "Fandt ingen beskeder i filerne. Kontrollér, at du valgte den rigtige eksport.",
        );
        return;
      }
      setKind(detected);
      setPeople(pickPeople(summary));
      setMessage(
        summary.length > MAX_PEOPLE
          ? `Fandt ${summary.length} personer og numre. Alle med navn og de numre med flest beskeder – ${MAX_PEOPLE} i alt – bliver gemt.`
          : "",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Filerne kunne ikke læses.");
    } finally {
      setProgress(null);
    }
  }

  function save() {
    if (!kind || !people) return;
    startTransition(async () => {
      try {
        const result = await importArchive({
          kind,
          fileName: fileNames.join(", ").slice(0, 200),
          people,
        });
        if (!result.ok) {
          setMessage(result.error);
          return;
        }
        setMessage(
          `${result.messageCount} beskeder fra ${result.personCount} personer blev gemt. ` +
            `${result.created} nye venner blev oprettet, ${result.matched} fandtes i forvejen.` +
            (result.skipped ? ` ${result.skipped} numre uden navn passede ikke på nogen ven og blev sprunget over.` : ""),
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
  const unnamed = people?.filter((p) => !hasContactName(p)).length ?? 0;

  return (
    <div className="space-y-4">
      <label htmlFor="archive-files" className="block font-semibold">
        Vælg arkivfiler
      </label>
      <input
        id="archive-files"
        type="file"
        multiple
        accept=".xml,.csv,.mbox,.json"
        disabled={pending || progress !== null}
        onChange={(event) => void load(event.target.files)}
      />
      <p className="text-sm">
        SMS og opkald: XML-filerne (sms-… og calls-…) fra “SMS Backup &amp; Restore”. Opkald tæller kun, når I
        faktisk talte sammen. E-mail: .mbox fra Google Takeout eller din mailklient. Facebook:
        message_1.json-filerne fra “Dine oplysninger på Facebook”. Filerne læses i browseren; kun antal beskeder, datoer
        og kontaktoplysninger sendes videre. Store SMS-backups (flere GB) kan tage et par minutter.
      </p>

      {progress !== null && (
        <p role="status">
          Læser backuppen … {progress} %
          <progress className="mt-1 block w-full" max={100} value={progress} />
        </p>
      )}

      {people && kind && (
        <div className="space-y-3 rounded-2xl bg-cream p-4">
          <p className="font-bold">
            {ARCHIVE_LABEL[kind]}: {people.length} personer · {total.toLocaleString("da-DK")}{" "}
            {kind === "calls" ? "opkald" : "beskeder"}
          </p>
          {unnamed > 0 && (
            <p className="text-sm text-ink-soft">
              {unnamed} af dem er kun et nummer uden navn. De kobles på de venner, der har nummeret – ellers springes de
              over.
            </p>
          )}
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
            {pending ? "Gemmer …" : `Gem ${people.length} personer i arkivet`}
          </button>
          {message && (
            <p role="status" className="font-semibold">
              {message}
            </p>
          )}
        </div>
      )}

      {message && !(people && kind) && <p role="status">{message}</p>}
    </div>
  );
}

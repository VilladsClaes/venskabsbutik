"use client";

import { useState } from "react";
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

/** Vercel tillader højst ca. 4 MB pr. forespørgsel, og databasen kan ikke skrive for mange rækker i ét kald */
const MAX_BATCH_BYTES = 1.5 * 1024 * 1024;
const MAX_BATCH_PEOPLE = 500;

/** Deler personerne i bidder, så både forespørgslen og databaseskrivningen bliver lille nok */
function makeBatches(people: PersonSummary[]): PersonSummary[][] {
  const encoder = new TextEncoder();
  const batches: PersonSummary[][] = [];
  let current: PersonSummary[] = [];
  let bytes = 0;
  for (const person of people) {
    const size = encoder.encode(JSON.stringify(person)).length;
    if (current.length && (current.length >= MAX_BATCH_PEOPLE || bytes + size > MAX_BATCH_BYTES)) {
      batches.push(current);
      current = [];
      bytes = 0;
    }
    current.push(person);
    bytes += size;
  }
  if (current.length) batches.push(current);
  return batches;
}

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
  return [...named, ...unnamed];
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
  const [saved, setSaved] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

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
      // Opkald har ingen tekst – kun tal og datoer
      if (detected === "calls") summary = summary.map((p) => ({ ...p, messages: [] }));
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
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Filerne kunne ikke læses.");
    } finally {
      setProgress(null);
    }
  }

  async function save() {
    if (!kind || !people || saving) return;
    const batches = makeBatches(people);
    const totalPeople = people.length;
    const sum = { created: 0, matched: 0, skipped: 0, messageCount: 0, personCount: 0 };
    let done = 0;
    let importId: number | undefined;
    setSaving(true);
    setSaved(0);
    try {
      for (const batch of batches) {
        const result = await importArchive({
          kind,
          fileName: fileNames.join(", ").slice(0, 200),
          people: batch,
          ...(importId === undefined ? {} : { importId }),
        });
        if (!result.ok) {
          setMessage(
            done > 0
              ? `${done} af ${totalPeople} personer blev gemt, før det stoppede. ${result.error} Prøv igen – de gemte personer bliver ikke talt dobbelt.`
              : result.error,
          );
          return;
        }
        importId = result.importId;
        sum.created += result.created;
        sum.matched += result.matched;
        sum.skipped += result.skipped;
        sum.messageCount += result.messageCount;
        sum.personCount += result.personCount;
        done += batch.length;
        setSaved(done);
      }
      setMessage(
        `${sum.messageCount} beskeder fra ${sum.personCount} personer blev gemt. ` +
          `${sum.created} nye venner blev oprettet, ${sum.matched} fandtes i forvejen.` +
          (sum.skipped ? ` ${sum.skipped} numre uden navn passede ikke på nogen ven og blev sprunget over.` : "") +
          (kind === "calls" ? "" : " Beskederne ligger krypteret på hver vens side."),
      );
      setPeople(null);
      setKind(null);
      setFileNames([]);
    } catch {
      setMessage(
        done > 0
          ? `${done} af ${totalPeople} personer blev gemt, før det stoppede. Prøv igen – de gemte personer bliver ikke talt dobbelt.`
          : "Importen mislykkedes. Kontrollér arkivet, og prøv igen.",
      );
    } finally {
      setSaved(null);
      setSaving(false);
    }
  }

  const total = people?.reduce((n, p) => n + p.messageCount, 0) ?? 0;
  const unnamed = people?.filter((p) => !hasContactName(p)).length ?? 0;
  const busy = saving || progress !== null;

  return (
    <div className="space-y-4">
      <label
        htmlFor="archive-files"
        className={`flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-[3px] border-dashed border-ink/40 bg-cream/70 px-5 py-6 text-center transition hover:border-ink hover:bg-white focus-within:border-ink focus-within:ring-4 focus-within:ring-sun ${
          busy ? "pointer-events-none opacity-55" : ""
        }`}
      >
        <span className="btn btn-sun pointer-events-none">
          📂 {fileNames.length ? "Vælg andre filer" : "Vælg arkivfiler"}
        </span>
        <span className="max-w-full break-words text-sm text-ink-soft">
          {fileNames.length === 1
            ? fileNames[0]
            : fileNames.length > 1
              ? `${fileNames.length} filer valgt – første er ${fileNames[0]}`
              : "Klik her og vælg XML-, CSV-, MBOX- eller JSON-filer"}
        </span>
        <input
          id="archive-files"
          type="file"
          multiple
          accept=".xml,.csv,.mbox,.json"
          disabled={busy}
          className="sr-only"
          onChange={(event) => void load(event.target.files)}
        />
      </label>
      <p className="text-sm">
        SMS og opkald: XML-filerne (sms-… og calls-…) fra “SMS Backup &amp; Restore”. Opkald tæller kun, når I
        faktisk talte sammen. E-mail: .mbox fra Google Takeout eller din mailklient. Facebook:
        message_1.json-filerne fra “Dine oplysninger på Facebook”. Filerne læses i browseren, og beskedteksterne
        gemmes krypteret i databasen, så du kan læse dem på hver vens side. Kontaktoplysninger og antal pr. år gemmes
        som før. Store SMS-backups (flere GB) kan tage et par minutter.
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
          <button type="button" className="btn btn-sun" disabled={saving} onClick={() => void save()}>
            {saving
              ? saved
                ? `Gemmer … ${saved} af ${people.length} personer`
                : "Gemmer …"
              : `Gem ${people.length} personer i arkivet`}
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

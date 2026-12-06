"use client";

import { useRef, useState } from "react";
import { mapContactCsv, parseContactCsv, type ContactColumns, type ContactCsv } from "@/lib/contact-csv";
import type { ImportContact } from "@/lib/contact-import";

const emptyColumns: ContactColumns = { name: "", surname: "", email: "", phone: "" };

export function ContactCsvInput({ disabled, onReview, onChange }: { disabled: boolean; onReview: (contacts: ImportContact[]) => void; onChange: () => void }) {
  const [csv, setCsv] = useState<ContactCsv | null>(null);
  const [columns, setColumns] = useState<ContactColumns>(emptyColumns);
  const [error, setError] = useState("");
  const fileVersion = useRef(0);

  async function loadFile(file: File | undefined) {
    const version = ++fileVersion.current;
    onChange();
    setCsv(null);
    setColumns(emptyColumns);
    setError("");
    if (!file) return;
    if (file.size > 2_000_000) {
      setError("Filen er for stor (maks. 2 MB).");
      return;
    }
    try {
      const bytes = await file.arrayBuffer();
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const parsed = parseContactCsv(text);
      if (version === fileVersion.current) setCsv(parsed);
    } catch (e) {
      if (version === fileVersion.current) setError(e instanceof TypeError ? "Filen skal være kodet som UTF-8." : e instanceof Error ? e.message : "Filen kunne ikke læses.");
    }
  }

  function review() {
    setError("");
    try {
      if (!csv) throw new Error("Vælg en CSV-fil først.");
      onReview(mapContactCsv(csv, columns));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kontakterne kunne ikke læses.");
    }
  }

  const fields: { key: keyof ContactColumns; label: string }[] = [
    { key: "name", label: "Navn eller fornavn (påkrævet)" },
    { key: "surname", label: "Efternavn (valgfrit)" },
    { key: "email", label: "E-mail (valgfrit)" },
    { key: "phone", label: "Telefon (valgfrit)" },
  ];

  return (
    <div className="space-y-3">
      <label htmlFor="contacts-csv" className="block font-semibold">CSV-eksport fra Google Contacts eller Outlook</label>
      <input id="contacts-csv" type="file" accept=".csv,text/csv" disabled={disabled}
        onChange={(event) => void loadFile(event.target.files?.[0])} />
      <p className="text-sm">Filen læses i browseren. Vælg kolonnerne; kun de valgte kontaktfelter sendes til gennemgang.</p>
      {csv && (
        <>
          <p>{csv.rows.length} datalinjer. Vælg kolonner ud fra filens overskrifter.</p>
          {fields.map(({ key, label }) => (
            <label key={key} className="block">
              <span className="block font-semibold">{label}</span>
              <select className="input w-full" disabled={disabled} value={columns[key]}
                onChange={(event) => { onChange(); setColumns({ ...columns, [key]: event.target.value }); }}>
                <option value="">Ikke valgt</option>
                {csv.headers.map((header, i) => <option key={i} value={String(i)}>{header || `(kolonne ${i + 1})`}</option>)}
              </select>
            </label>
          ))}
          <button type="button" className="btn btn-sun" disabled={disabled} onClick={review}>Gennemgå CSV-kontakter</button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

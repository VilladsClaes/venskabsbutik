import Papa from "papaparse";
import { contactSchema, contactsSchema, MAX_CONTACTS, normalizeContact } from "./contact-import";

export type ContactCsv = { headers: string[]; rows: string[][] };
export type ContactColumns = { name: string; surname: string; email: string; phone: string };

export function parseContactCsv(text: string): ContactCsv {
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), {
    delimiter: "",
    skipEmptyLines: "greedy",
  });
  if (parsed.errors.length) throw new Error("CSV-filen kunne ikke læses. Kontrollér formatet og UTF-8-kodningen.");
  const [headers, ...rows] = parsed.data;
  if (!headers || !rows.length || rows.length > MAX_CONTACTS) {
    throw new Error(`CSV-filen skal indeholde en overskriftslinje og mellem 1 og ${MAX_CONTACTS} kontakter.`);
  }
  if (headers.length < 2 || rows.some((row) => row.length !== headers.length)) {
    throw new Error("CSV-filen har ikke samme antal kolonner på alle linjer.");
  }
  return { headers, rows };
}

export function mapContactCsv(csv: ContactCsv, columns: ContactColumns) {
  function index(value: string) {
    if (value === "") return -1;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0 || n >= csv.headers.length) throw new Error("Vælg gyldige kolonner.");
    return n;
  }
  const name = index(columns.name);
  const surname = index(columns.surname);
  const email = index(columns.email);
  const phone = index(columns.phone);
  if (name < 0) throw new Error("Vælg en kolonne til navn.");
  const used = [name, surname, email, phone].filter((i) => i >= 0);
  if (new Set(used).size !== used.length) throw new Error("Vælg forskellige kolonner til hvert felt.");
  const contacts = csv.rows.map((row, i) => {
    const result = contactSchema.safeParse({
      name: [row[name], surname >= 0 ? row[surname] : ""].filter(Boolean).join(" ").trim(),
      email: email >= 0 ? row[email].trim().toLowerCase() : "",
      phone: phone >= 0 ? row[phone].trim() : "",
    });
    if (!result.success) throw new Error(`Kontrollér navn, e-mail og telefon på datalinje ${i + 1}.`);
    return normalizeContact(result.data);
  });
  return contactsSchema.parse(contacts);
}

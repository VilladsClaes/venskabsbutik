import { z } from "zod";

export const contactSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.union([z.literal(""), z.email().max(254)]),
  phone: z.string().trim().max(40),
}).strict();

/** Så mange kontakter kan gennemgås og oprettes ad gangen */
export const MAX_CONTACTS = 500;

export const contactsSchema = z.array(contactSchema).min(1).max(MAX_CONTACTS);
export type ImportContact = z.infer<typeof contactSchema>;
export type ExistingContact = { name: string; email: string | null; phone: string | null };

export function normalizeContact(contact: ImportContact): ImportContact {
  return {
    name: contact.name.trim().replace(/\s+/g, " "),
    email: contact.email.trim().toLowerCase(),
    phone: contact.phone.trim(),
  };
}

/** Renser en kontakt fra en ekstern kilde, så den altid kan gemmes. */
export function sanitizeContact(contact: ImportContact): ImportContact | null {
  const name = contact.name.trim().replace(/\s+/g, " ").slice(0, 120);
  if (!name) return null;
  const email = contact.email.trim().toLowerCase();
  const phone = contact.phone.trim();
  const validEmail = email.length <= 254 && contactSchema.shape.email.safeParse(email).success ? email : "";
  return { name, email: validEmail, phone: phone.length <= 40 ? phone : "" };
}

function keys(contact: ExistingContact) {
  const phone = contact.phone?.replace(/[\s().-]/g, "") ?? "";
  return {
    name: contact.name.trim().replace(/\s+/g, " ").toLocaleLowerCase("da-DK"),
    email: contact.email?.trim().toLowerCase() ?? "",
    phone: /\d/.test(phone) ? phone : "",
  };
}

/**
 * Finder mulige dubletter for hver kontakt ved at indeksere listen én gang.
 * Med sameList=true ignoreres kontakten sig selv (når listen og de andre er samme liste).
 */
export function findContactDuplicates(
  contacts: ExistingContact[],
  others: ExistingContact[],
  sameList = false,
): string[][] {
  const byName = new Map<string, number[]>();
  const byEmail = new Map<string, number[]>();
  const byPhone = new Map<string, number[]>();
  const add = (map: Map<string, number[]>, key: string, index: number) => {
    if (!key) return;
    const list = map.get(key);
    if (list) list.push(index);
    else map.set(key, [index]);
  };
  others.forEach((other, index) => {
    const k = keys(other);
    add(byName, k.name, index);
    add(byEmail, k.email, index);
    add(byPhone, k.phone, index);
  });
  return contacts.map((contact, self) => {
    const k = keys(contact);
    const matches = (map: Map<string, number[]>, key: string) =>
      !!key && (map.get(key) ?? []).some((index) => !sameList || index !== self);
    const reasons: string[] = [];
    if (matches(byName, k.name)) reasons.push("navn");
    if (matches(byEmail, k.email)) reasons.push("e-mail");
    if (matches(byPhone, k.phone)) reasons.push("telefon");
    return reasons;
  });
}

export function duplicateReasons(contact: ExistingContact, others: ExistingContact[]): string[] {
  return findContactDuplicates([contact], others)[0];
}

export function parseContactLines(text: string): ImportContact[] {
  if (text.length > 100_000) throw new Error("Listen er for stor.");
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  const contacts = lines.map((line, index) => {
    const fields = line.split("\t");
    if (fields.length > 3) throw new Error(`Linje ${index + 1} har flere end tre felter.`);
    const result = contactSchema.safeParse({
      name: fields[0]?.trim() ?? "",
      email: (fields[1] ?? "").trim().toLowerCase(),
      phone: (fields[2] ?? "").trim(),
    });
    if (!result.success) throw new Error(`Kontrollér navn, e-mail og telefon på linje ${index + 1}.`);
    return normalizeContact(result.data);
  });
  if (!contactsSchema.safeParse(contacts).success) throw new Error(`Indtast mellem 1 og ${MAX_CONTACTS} kontakter ad gangen.`);
  return contacts;
}

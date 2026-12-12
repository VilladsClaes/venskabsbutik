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

function keys(contact: ExistingContact) {
  const phone = contact.phone?.replace(/[\s().-]/g, "") ?? "";
  return {
    name: contact.name.trim().replace(/\s+/g, " ").toLocaleLowerCase("da-DK"),
    email: contact.email?.trim().toLowerCase() ?? "",
    phone: /\d/.test(phone) ? phone : "",
  };
}

export function duplicateReasons(contact: ExistingContact, others: ExistingContact[]): string[] {
  const candidate = keys(contact);
  const reasons = new Set<string>();
  for (const other of others) {
    const existing = keys(other);
    if (candidate.name && candidate.name === existing.name) reasons.add("navn");
    if (candidate.email && candidate.email === existing.email) reasons.add("e-mail");
    if (candidate.phone && candidate.phone === existing.phone) reasons.add("telefon");
  }
  return [...reasons];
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

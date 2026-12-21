"use server";

import { revalidatePath } from "next/cache";
import { db, schema as s } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { contactsSchema, findContactDuplicates, normalizeContact, type ImportContact } from "@/lib/contact-import";
import { fetchContactsFromGoogle, removeContactConnection } from "@/lib/contacts";

async function existingContacts() {
  return db.select({ name: s.customers.name, email: s.customers.email, phone: s.customers.phone }).from(s.customers);
}

export async function previewContacts(input: ImportContact[]) {
  await requireAdmin();
  const contacts = contactsSchema.parse(input).map(normalizeContact);
  const existing = await existingContacts();
  const existingReasons = findContactDuplicates(contacts, existing);
  const batchReasons = findContactDuplicates(contacts, contacts, true);
  return contacts.map((contact, i) => ({
    contact,
    existing: existingReasons[i],
    batch: batchReasons[i],
  }));
}

/** Henter vennelisten fra den tilsluttede Google-konto (server action til import-siden) */
export async function fetchGoogleContactsAction() {
  await requireAdmin();
  try {
    return { ok: true as const, ...(await fetchContactsFromGoogle()) };
  } catch (e) {
    return { ok: false as const, error: e instanceof Error ? e.message : "Kunne ikke hente kontakterne fra Google." };
  }
}

export async function disconnectGoogleContacts() {
  await requireAdmin();
  await removeContactConnection();
  revalidatePath("/admin/kunder/import");
}

export async function importContacts(input: ImportContact[]) {
  await requireAdmin();
  const contacts = contactsSchema.parse(input).map(normalizeContact);
  const result = await db.transaction(async (tx) => {
    const existing = await tx.select({ name: s.customers.name, email: s.customers.email, phone: s.customers.phone }).from(s.customers);
    const hasDuplicate =
      findContactDuplicates(contacts, existing).some((reasons) => reasons.length > 0) ||
      findContactDuplicates(contacts, contacts, true).some((reasons) => reasons.length > 0);
    if (hasDuplicate) {
      return { ok: false as const, error: "Mulig dublet fundet. Gennemgå listen igen; ingen kontakter blev oprettet." };
    }
    await tx.insert(s.customers).values(contacts.map((contact) => ({
      name: contact.name,
      email: contact.email || null,
      phone: contact.phone || null,
      origin: "arkiv" as const,
      allowMention: false,
    })));
    return { ok: true as const, count: contacts.length };
  });
  if (result.ok) revalidatePath("/admin/kunder");
  return result;
}

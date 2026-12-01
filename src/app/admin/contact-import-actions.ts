"use server";

import { revalidatePath } from "next/cache";
import { db, schema as s } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { contactsSchema, duplicateReasons, normalizeContact, type ImportContact } from "@/lib/contact-import";

async function existingContacts() {
  return db.select({ name: s.customers.name, email: s.customers.email, phone: s.customers.phone }).from(s.customers);
}

export async function previewContacts(input: ImportContact[]) {
  await requireAdmin();
  const contacts = contactsSchema.parse(input).map(normalizeContact);
  const existing = await existingContacts();
  return contacts.map((contact, i) => ({
    contact,
    existing: duplicateReasons(contact, existing),
    batch: duplicateReasons(contact, contacts.filter((_, j) => i !== j)),
  }));
}

export async function importContacts(input: ImportContact[]) {
  await requireAdmin();
  const contacts = contactsSchema.parse(input).map(normalizeContact);
  const result = await db.transaction(async (tx) => {
    const existing = await tx.select({ name: s.customers.name, email: s.customers.email, phone: s.customers.phone }).from(s.customers);
    for (const contact of contacts) {
      if (duplicateReasons(contact, existing).length) {
        return { ok: false as const, error: "Mulig dublet fundet. Gennemgå listen igen; ingen kontakter blev oprettet." };
      }
      existing.push(contact);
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

import Link from "next/link";
import { AdminTitle } from "@/components/admin-ui";
import { ContactImport } from "@/components/contact-import";
import { contactsConfigured, getContactConnection } from "@/lib/contacts";

export default async function ImportPage({ searchParams }: PageProps<"/admin/kunder/import">) {
  const { besked } = await searchParams;
  const connection = await getContactConnection();

  return (
    <div className="space-y-6">
      <AdminTitle sub="Hent fra Google eller Facebook, eller upload en fil – og vælg selv, hvem der skal oprettes.">
        Importér venner
      </AdminTitle>
      <div className="flex flex-wrap gap-4">
        <Link href="/admin/kunder" className="font-semibold underline">← Tilbage til kunder</Link>
        <Link href="/admin/kunder/arkiv" className="font-semibold underline">Upload SMS- og mailarkiver 🗂️</Link>
      </div>
      {besked && (
        <p className="rounded-2xl border-[3px] border-ink bg-mint px-4 py-3 font-semibold" role="status">
          {String(besked)}
        </p>
      )}
      <div className="card space-y-4 p-5">
        <p>
          Du kan hente vennelisten fra Google Contacts (din Gmail-konto), uploade Facebook-eksporten{" "}
          <code>friends.json</code> eller bruge en CSV-fil. Kun navn, e-mail og telefon kan importeres. Indsæt ikke
          noter eller hemmeligheder.
        </p>
        <ContactImport
          google={{
            configured: contactsConfigured(),
            email: connection?.accountEmail || (connection ? "tilsluttet" : null),
            lastError: connection?.lastError ?? null,
          }}
        />
      </div>
    </div>
  );
}

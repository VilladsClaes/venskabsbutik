import Link from "next/link";
import { AdminTitle } from "@/components/admin-ui";
import { ContactImport } from "@/components/contact-import";

export default function ImportPage() {
  return (
    <div className="space-y-6">
      <AdminTitle sub="Kontrollér og vælg kontakter, før de oprettes.">Importér venner</AdminTitle>
      <Link href="/admin/kunder" className="font-semibold underline">← Tilbage til kunder</Link>
      <div className="card space-y-4 p-5">
        <p>Der er ingen direkte forbindelse til Outlook, Google Contacts eller OneNote. Vælg en lokal CSV-eksport, eller klargør selv en liste; kun navn, e-mail og telefon kan importeres. Indsæt ikke noter eller hemmeligheder.</p>
        <ContactImport />
      </div>
    </div>
  );
}

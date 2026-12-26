import type { Metadata } from "next";
import Link from "next/link";
import { BuyCta, ExperienceHero } from "@/components/experience-bits";

export const metadata: Metadata = {
  title: "Samtalebrevet",
  description: "Skriv et gratis samtalebrev med et kompliment og et spørgsmål, og send det til en ven.",
};

export default function SamtalebrevPage() {
  return (
    <>
      <ExperienceHero emoji="💌" title="Samtalebrevet" color="#e6ccb2">
        Skriv et kompliment og et spørgsmål på skrivemaskinen, og send brevet til en ven. Det er gratis. Vil du have et
        rigtigt brev fra mig, kan du bestille det bagefter.
      </ExperienceHero>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-10">
        <div className="flex flex-wrap justify-center gap-3">
          <a className="btn btn-coral" href="https://breve.villadsclaes.dk/" target="_blank" rel="noopener">
            Åbn brevet i fuld skærm
          </a>
          <Link href="/tjenester/noget-at-snakke-om" className="btn btn-sun">
            Få et spørgsmål hver dag
          </Link>
        </div>
        <iframe
          title="Dagens brev"
          src="https://breve.villadsclaes.dk/"
          className="h-[80vh] min-h-[560px] w-full rounded-xl border-[3px] border-ink bg-[#140f0b]"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
        <BuyCta slug="haandskrevet-brev" label="Bestil et håndskrevet brev fra mig" />
      </div>
    </>
  );
}

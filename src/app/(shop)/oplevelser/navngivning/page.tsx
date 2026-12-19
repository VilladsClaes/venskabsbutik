import type { Metadata } from "next";
import { ExperienceHero } from "@/components/experience-bits";
import { Navngivning } from "@/components/navngivning";

export const metadata: Metadata = {
  title: "Navneværkstedet – alle godkendte navne og navnegenerator",
  description: "Søg i alle godkendte danske fornavne, og byg nye navne af forled og efterled. Bestil “Jeg navngiver din baby”.",
};

export default function NavngivningPage() {
  return (
    <>
      <ExperienceHero emoji="👶" title="Navneværkstedet" color="#ffd6c9">
        Søg i alle godkendte danske fornavne, og byg dit eget navn af forled og efterled. Find et navn til babyen – eller
        lad mig gøre det.
      </ExperienceHero>
      <div className="mx-auto max-w-6xl px-4 py-10">
        <Navngivning />
      </div>
    </>
  );
}

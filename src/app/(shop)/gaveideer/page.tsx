import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ProductCard } from "@/components/product-bits";
import { Reveal } from "@/components/reveal";
import { DriftingClouds, Rainbow, RisingEmojis } from "@/components/sky";
import { GIFT_CARD_SLUG } from "@/lib/gift-card";
import { getShopProducts, type ShopProduct } from "@/lib/queries";
import { KEYWORDS, socialMetadata } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

const TITLE = "Gaveideer til venner og værtindegaver";
const OG_TITLE = "Gaveideer – sjove gaver, værtindegaver og gavekort";
const DESCRIPTION =
  "Gaveideer til venner, veninder og værtindegaver: køb et gavekort, et digt, en fælles oplevelse eller hjælp i hverdagen. Se udvalget og bliv inspireret.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: KEYWORDS,
  alternates: { canonical: "/gaveideer" },
  ...socialMetadata({
    title: OG_TITLE,
    description: DESCRIPTION,
    path: "/gaveideer",
    image: "/og/gaveideer",
    imageAlt: "Gaveideer til venner, veninder og værtindegaver – Venskabsbutikken",
  }),
};

const SECTIONS: {
  id: string;
  emoji: string;
  title: string;
  intro: string;
  slugs: string[];
  links?: { href: string; label: string }[];
}[] = [
  {
    id: "vaertindegaver",
    emoji: "💐",
    title: "Værtindegaver, der bliver brugt",
    intro:
      "Kom ikke tomhændet. Her er værtindegaver, som faktisk gør noget godt for den, der inviterede: blomster, hjælp i huset, et håndskrevet brev eller en personlig sang.",
    slugs: ["vanding-af-blomster", "husligt-hjaelp", "haandskrevet-brev", "personlig-sang"],
  },
  {
    id: "kaerlighed",
    emoji: "❤️",
    title: "Kærlighed og ord fra hjertet",
    intro:
      "Et digt, en godnathistorie, et kærligt råd eller en undskyldning, der faktisk bliver sagt højt. Gaveideer til kærligheden – og til venner, du holder af.",
    slugs: ["digt", "kaerlighedsraad", "godnathistorie", "undskyldning"],
  },
  {
    id: "hvad-skal-jeg-lave",
    emoji: "🏕️",
    title: "Hvad skal jeg lave? Fælles oplevelser",
    intro:
      "Lav noget sammen i stedet for kun at skrive om det. Her er fælles oplevelser for venner – og i kalenderen kan du se, hvad der sker lige nu.",
    slugs: ["bow-combat", "vandretur", "picnic-kurv", "saunatur"],
    links: [
      { href: "/kalender", label: "Se kalenderen 🗓️" },
      { href: "/oplevelser", label: "Se oplevelserne 🎡" },
    ],
  },
  {
    id: "livsindhold",
    emoji: "💛",
    title: "Livsindhold og personlige gaver",
    intro:
      "Gaver, der handler om at være i hinandens liv: faste besøg, minder, samtaler og små tjenester, der giver hverdagen mere livsindhold.",
    slugs: ["venskabsabonnement", "et-minde", "noget-at-snakke-om", "jeg-lytter"],
  },
  {
    id: "sjove-gaver",
    emoji: "🎉",
    title: "Sjove gaver til venner",
    intro: "Når gaven skal være lidt fjollet, men stadig betyde noget. Sjove gaver til venner, veninder og kollegaer.",
    slugs: ["svipp-boks", "lussing", "vittigheder", "gaekkebrev"],
  },
];

function faqItems(productCount: number) {
  return [
    {
      q: "Hvad skal jeg give i værtindegave?",
      a: "Giv noget, der bliver brugt: blomster der vandes, hjælp i huset eller køkkenet, et håndskrevet brev eller en personlig sang. Alle værtindegaverne kan købes enkeltvis og leveres med et smil.",
    },
    {
      q: "Hvad kan man give en ven, der har alt?",
      a: `Giv et gavekort på et valgfrit beløb – “Giv et venskab i gave” – så vælger vennen selv mellem ${productCount} venskabstjenester. Eller køb en fælles oplevelse som vandretur, picnic eller saunatur.`,
    },
    {
      q: "Hvad skal jeg lave med mine venner?",
      a: "Kig i kalenderen efter kommende events som bow combat, cykelture, vandreture, gløgg og æbleskiver eller picnic i Mols Bjerge. Du kan også købe en af de faste fælles oplevelser og finde en dato sammen med Villads.",
    },
    {
      q: "Kan man give et gavekort til en, man gerne vil lære at kende?",
      a: "Ja. Gavekortet findes i finurlige varianter som “Til en, du gerne vil være ven med”, “Til en gammel ven, du glemte at ringe til” og “Til en, der har alt – undtagen en ven”. Du bestemmer beløbet, og modtageren indløser gavekortet på tjenesterne.",
    },
    {
      q: "Hvad betyder livsindhold her?",
      a: "Livsindhold er de ting, der fylder livet: venner, kærlighed, minder og fælles oplevelser. Vælg fx “Et minde af mine”, “Noget at snakke om”, “Jeg lytter i 10 minutter” eller et venskabsabonnement med faste kaffebesøg.",
    },
    {
      q: "Hvordan køber og betaler jeg?",
      a: "Læg gaveideen i kurven, svar på et par spørgsmål, og betal med MobilePay, kort, bank eller krypto. Du får et ordrenummer med det samme – se alle måder under “Sådan betaler du”.",
    },
  ];
}

export default async function GiftIdeasPage() {
  const products = await getShopProducts();
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  const giftCard = bySlug.get(GIFT_CARD_SLUG);
  const sections = SECTIONS.map((s) => ({
    ...s,
    items: s.slugs.map((slug) => bySlug.get(slug)).filter((p): p is ShopProduct => Boolean(p)),
  })).filter((s) => s.items.length > 0);
  const faq = faqItems(products.length);
  const url = `${SITE_URL}/gaveideer`;

  const picks = [
    ...new Set([GIFT_CARD_SLUG, ...sections.flatMap((s) => s.items.map((p) => p.slug))]),
  ]
    .map((slug) => bySlug.get(slug))
    .filter((p): p is ShopProduct => Boolean(p));

  // Strukturerede data: side, liste over gaveideer og ofte stillede spørgsmål
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": url,
        url,
        name: OG_TITLE,
        description: DESCRIPTION,
        inLanguage: "da-DK",
        isPartOf: { "@id": `${SITE_URL}/#website` },
      },
      {
        "@type": "ItemList",
        name: "Gaveideer fra Venskabsbutikken",
        numberOfItems: picks.length,
        itemListElement: picks.map((p, i) => ({
          "@type": "ListItem",
          position: i + 1,
          url: `${SITE_URL}/tjenester/${p.slug}`,
          name: p.name,
        })),
      },
      {
        "@type": "FAQPage",
        mainEntity: faq.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

      <section className="relative overflow-hidden border-b-[3px] border-ink bg-gradient-to-b from-[#ffe5ec] via-sky to-cream">
        <DriftingClouds count={4} />
        <RisingEmojis count={12} emojis={["🎁", "💌", "❤️", "💛", "🎂", "🏕️", "🎉", "💐"]} />
        <div className="relative z-10 mx-auto max-w-4xl px-4 py-16 text-center">
          <Rainbow width={320} className="mx-auto max-w-full" />
          <h1 className="-mt-6 text-5xl font-bold sm:text-6xl">Gaveideer</h1>
          <p className="mx-auto mt-4 max-w-2xl text-xl font-semibold">
            Gaveideer til venner, veninder og værtindegaver – fra det fjollede til det, der varmer. Kærlighed, venskaber
            og livsindhold i små, overkommelige bidder.
          </p>
          <nav aria-label="Gaveideer" className="mt-7 flex flex-wrap justify-center gap-2">
            {giftCard && (
              <a href="#gavekort" className="rounded-full border-2 border-ink bg-sun px-3.5 py-1.5 text-sm font-bold">
                🎁 Gavekort
              </a>
            )}
            {sections.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="rounded-full border-2 border-ink bg-white px-3.5 py-1.5 text-sm font-bold transition hover:bg-[#fff3b0]"
              >
                {s.emoji} {s.title.split(",")[0].split("?")[0]}
              </a>
            ))}
          </nav>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-20 px-4 py-14">
        {giftCard && (
          <section id="gavekort" className="scroll-mt-24">
            <Reveal className="card relative grid overflow-hidden bg-[#ffe5ec] md:grid-cols-[1fr_1.05fr]">
              <div className="relative aspect-[4/3] border-b-[3px] border-ink md:aspect-auto md:min-h-[340px] md:border-b-0 md:border-r-[3px]">
                <Image
                  src={giftCard.image ?? "/images/products/giv-et-venskab-i-gave.jpg"}
                  alt="Gavekort: Giv et venskab i gave"
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  className="object-cover object-[50%_35%]"
                />
                <span className="absolute left-4 top-4 rotate-[-3deg] rounded-full border-[3px] border-ink bg-sun px-4 py-1 font-display font-bold shadow-[0_4px_0_0_#2b2d42]">
                  🎁 Gavekort
                </span>
              </div>
              <div className="flex flex-col justify-center p-6 sm:p-9">
                <p className="font-display text-lg font-semibold text-coral">Til venner, veninder og venner af venner</p>
                <h2 className="mt-1 text-4xl font-bold leading-tight sm:text-5xl">Giv et venskab i gave</h2>
                <p className="mt-3 text-lg font-semibold">
                  Køb et gavekort på et valgfrit beløb, og giv det til en ven eller veninde. Vælg mellem finurlige
                  gavekort som “Til en, der har alt – undtagen en ven” eller “Til en, du gerne vil være ven med”.
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <Link href={`/tjenester/${GIFT_CARD_SLUG}`} className="btn btn-coral text-lg">
                    Køb et gavekort 🎁
                  </Link>
                  <span className="text-sm font-semibold text-ink-soft">Fra 10 kr. – du vælger selv beløbet</span>
                </div>
              </div>
            </Reveal>
          </section>
        )}

        {sections.map((s) => (
          <section key={s.id} id={s.id} className="scroll-mt-24">
            <Reveal className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-3xl font-bold sm:text-4xl">
                  <span aria-hidden="true">{s.emoji} </span>
                  {s.title}
                </h2>
                <p className="mt-2 max-w-2xl text-lg text-ink-soft">{s.intro}</p>
              </div>
              {s.links && (
                <div className="flex flex-wrap gap-2">
                  {s.links.map((l) => (
                    <Link key={l.href} href={l.href} className="btn btn-white">
                      {l.label}
                    </Link>
                  ))}
                </div>
              )}
            </Reveal>
            <ul className="mt-8 grid gap-7 sm:grid-cols-2 lg:grid-cols-4">
              {s.items.map((p, i) => (
                <Reveal as="li" key={p.id} delay={(i % 4) * 70}>
                  <ProductCard product={p} index={i} />
                </Reveal>
              ))}
            </ul>
          </section>
        ))}

        <section id="faq" className="scroll-mt-24">
          <Reveal className="text-center">
            <h2 className="text-3xl font-bold sm:text-4xl">Spørgsmål om gaveideer ❓</h2>
            <p className="mt-2 text-lg text-ink-soft">De spørgsmål, jeg oftest får, når folk leder efter en gave.</p>
          </Reveal>
          <ul className="mt-8 grid gap-5 md:grid-cols-2">
            {faq.map((f, i) => (
              <Reveal as="li" key={f.q} delay={(i % 2) * 80} className={`card p-5 ${i % 2 ? "bg-[#fff3b0]" : "bg-white"}`}>
                <h3 className="font-display text-xl font-bold">{f.q}</h3>
                <p className="mt-2">{f.a}</p>
              </Reveal>
            ))}
          </ul>
        </section>

        <Reveal className="card bg-sun p-7 text-center sm:p-9">
          <h2 className="text-3xl font-bold">Klar til at finde den rigtige gave? 🎁</h2>
          <p className="mx-auto mt-2 max-w-2xl text-lg font-semibold">
            Se alle venskabstjenester, tjek kalenderen for fælles oplevelser, eller køb et gavekort, hvis du er i tvivl.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link href="/tjenester" className="btn btn-coral text-lg">
              Alle gaveideer 🎁
            </Link>
            <Link href="/kalender" className="btn btn-white text-lg">
              Se kalenderen 🗓️
            </Link>
            <Link href="/om-venskaber" className="btn btn-white text-lg">
              Hvorfor venskaber? 🤝
            </Link>
          </div>
        </Reveal>
      </div>
    </>
  );
}

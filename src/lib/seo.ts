import type { Metadata } from "next";
import { SITE_URL } from "./site";

export const SITE_NAME = "Venskabsbutikken";

/** Gennemgående søgeord for butikken – bruges i metadata og strukturerede data */
export const KEYWORDS = [
  "gaveideer",
  "værtindegaver",
  "gavekort",
  "venskaber",
  "kærlighed",
  "venner",
  "hvad skal jeg lave",
  "livsindhold",
  "køb et venskab",
  "venskabstjenester",
  "sjove gaver",
  "personlige gaver",
  "oplevelser",
  "Aarhus",
];

/**
 * Samlet Open Graph- og Twitter-metadata til en side.
 * Next.js' metadata flettes ikke dybt, så siteName/locale/billede skal med hver gang.
 */
export function socialMetadata({
  title,
  description,
  path,
  image,
  imageAlt,
  type = "website",
}: {
  title: string;
  description: string;
  path: string;
  image: string;
  imageAlt: string;
  type?: "website" | "article";
}): Pick<Metadata, "openGraph" | "twitter"> {
  const url = /^https?:\/\//.test(path) ? path : `${SITE_URL}${path}`;
  const imageUrl = /^https?:\/\//.test(image) ? image : `${SITE_URL}${image}`;
  return {
    openGraph: {
      title,
      description,
      url,
      siteName: SITE_NAME,
      locale: "da_DK",
      type,
      images: [{ url: imageUrl, width: 1200, height: 630, alt: imageAlt }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [{ url: imageUrl, alt: imageAlt }],
    },
  };
}

import type { Metadata, Viewport } from "next";
import { Fredoka, Nunito } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { KEYWORDS, SITE_NAME, socialMetadata } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

const fredoka = Fredoka({ subsets: ["latin"], variable: "--font-fredoka", weight: ["400", "500", "600", "700"] });
const nunito = Nunito({ subsets: ["latin"], variable: "--font-nunito" });

const DEFAULT_TITLE = "Venskabsbutikken – gaveideer, værtindegaver og venskaber";
const DEFAULT_DESCRIPTION =
  "Gaveideer til venner og værtindegaver: køb et gavekort, et digt eller en fælles oplevelse hos Villads. Kærlighed, venskaber og livsindhold – betal med MobilePay.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: DEFAULT_TITLE,
    template: "%s · Venskabsbutikken",
  },
  description: DEFAULT_DESCRIPTION,
  keywords: KEYWORDS,
  applicationName: SITE_NAME,
  authors: [{ name: "Villads Claes", url: `${SITE_URL}/om-villads` }],
  creator: "Villads Claes",
  publisher: SITE_NAME,
  ...socialMetadata({
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    path: "/",
    image: "/og/forside",
    imageAlt: "Venskabsbutikken – gaveideer, værtindegaver og venskaber",
  }),
};

// Samlet entitet for butikken og Villads – hjælper Google med at forstå, hvem der står bag
const siteJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: SITE_NAME,
      description: DEFAULT_DESCRIPTION,
      inLanguage: "da-DK",
      publisher: { "@id": `${SITE_URL}/#villads` },
    },
    {
      "@type": "Person",
      "@id": `${SITE_URL}/#villads`,
      name: "Villads Claes",
      url: `${SITE_URL}/om-villads`,
      jobTitle: "Venskabsudbyder og forfatter",
      sameAs: [
        "https://www.facebook.com/VilladsClaes",
        "https://instagram.com/villadsclaes",
        "https://www.youtube.com/user/VilladsClaes/",
        "https://www.linkedin.com/pub/villads-claes/10/193/5a",
        "https://villadsclaes.substack.com/",
        "https://medium.com/@villadsclaes",
        "https://soundcloud.com/villadsclaes",
        "https://github.com/VilladsClaes",
      ],
    },
  ],
};

export const viewport: Viewport = { themeColor: "#ffd23f" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="da" className={`${fredoka.variable} ${nunito.variable}`}>
      <body className="min-h-screen antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd).replace(/</g, "\\u003c") }}
        />
        {children}
        {/* Cookiefri besøgsstatistik – aktiveres under "Analytics" i Vercel */}
        <Analytics />
      </body>
    </html>
  );
}

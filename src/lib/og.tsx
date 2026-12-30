import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { formatKr } from "./money";
import { SITE_HOST } from "./site";

// Fælles kort til delingsbilleder (Open Graph / Twitter) på 1200×630.
// Samme udtryk som butikken: blå himmel, sol, sky, regnbue og en skæv billedramme.

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CACHE_CONTROL = "public, max-age=3600, stale-while-revalidate=86400";

const font = readFile(join(process.cwd(), "assets/Fredoka-Bold.ttf"));

const TZ = "Europe/Copenhagen";

function mimeFor(url: string) {
  return /\.png(\?|$)/i.test(url) ? "image/png" : "image/jpeg";
}

/** Læser et lokalt foto fra public/ eller henter et billede fra Vercel Blob. GIF understøttes ikke. */
export async function loadOgPhoto(url?: string | null): Promise<string | null> {
  if (!url || !/\.(jpe?g|png)(\?|$)/i.test(url)) return null;
  try {
    if (url.startsWith("/images/")) {
      const data = await readFile(join(process.cwd(), "public", url));
      return `data:${mimeFor(url)};base64,${data.toString("base64")}`;
    }
    if (/^https?:\/\//i.test(url)) {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) return null;
      const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      if (type !== "image/jpeg" && type !== "image/png") return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength > 3_000_000) return null;
      return `data:${type};base64,${buf.toString("base64")}`;
    }
  } catch {
    return null;
  }
  return null;
}

export type OgCardInput = {
  emoji: string;
  color: string;
  photo?: string | null;
  eyebrow: string;
  title: string;
  description?: string;
  badge?: string;
};

const clamp = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** Skriftstørrelse efter længde, så selv lange produktnavne kan være i kortet */
function titleSize(title: string) {
  const n = title.length;
  if (n <= 16) return 80;
  if (n <= 26) return 68;
  if (n <= 38) return 58;
  if (n <= 56) return 48;
  if (n <= 78) return 42;
  return 38;
}

export async function renderOgCard(input: OgCardInput): Promise<ImageResponse> {
  const [fontData, photo] = await Promise.all([font, loadOgPhoto(input.photo)]);
  const title = clamp(input.title, 110);
  const eyebrow = clamp(input.eyebrow, 40);
  const description = input.description ? clamp(input.description, 68) : undefined;
  const badge = input.badge ? clamp(input.badge, 32) : undefined;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: "linear-gradient(180deg, #8ecae6 0%, #bde0fe 55%, #fff8e7 100%)",
          fontFamily: "Fredoka",
          color: "#2b2d42",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div style={{ position: "absolute", right: 34, top: 14, fontSize: 120, display: "flex" }}>☀️</div>
        <div style={{ position: "absolute", left: 442, top: 24, fontSize: 64, display: "flex" }}>☁️</div>
        <div style={{ position: "absolute", right: 22, bottom: 10, fontSize: 56, display: "flex" }}>🌈</div>

        <div style={{ display: "flex", alignItems: "center", padding: "56px 60px", gap: 52, width: "100%", height: "100%" }}>
          <div
            style={{
              width: 400,
              height: 400,
              borderRadius: 46,
              border: "8px solid #2b2d42",
              boxShadow: "0 14px 0 0 #2b2d42",
              background: input.color || "#ffd23f",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              overflow: "hidden",
              transform: "rotate(-3deg)",
              flexShrink: 0,
            }}
          >
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element -- ImageResponse kræver <img>
              <img src={photo} alt="" width={400} height={400} style={{ objectFit: "cover", width: 400, height: 400 }} />
            ) : (
              <div style={{ fontSize: 210, display: "flex" }}>{input.emoji}</div>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, height: 518, paddingTop: 4 }}>
            <div
              style={{
                display: "flex",
                alignSelf: "flex-start",
                maxWidth: "100%",
                background: "white",
                border: "5px solid #2b2d42",
                borderRadius: 999,
                padding: "7px 22px",
                fontSize: 30,
                whiteSpace: "nowrap",
                overflow: "hidden",
              }}
            >
              {eyebrow}
            </div>

            <div style={{ display: "flex", fontSize: titleSize(title), lineHeight: 1.04, marginTop: 22 }}>{title}</div>

            {description && (
              <div style={{ display: "flex", fontSize: 30, lineHeight: 1.25, marginTop: 16, color: "#4a4d66" }}>
                {description}
              </div>
            )}

            {badge && (
              <div
                style={{
                  display: "flex",
                  alignSelf: "flex-start",
                  maxWidth: "100%",
                  marginTop: 20,
                  background: "#ffd23f",
                  border: "5px solid #2b2d42",
                  borderRadius: 999,
                  padding: "7px 26px",
                  fontSize: 38,
                  boxShadow: "0 7px 0 0 #2b2d42",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                }}
              >
                {badge}
              </div>
            )}

            <div style={{ display: "flex", marginTop: "auto", fontSize: 28, color: "#5c5f7a" }}>
              {`🌞 Venskabsbutikken · ${SITE_HOST}`}
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [{ name: "Fredoka", data: fontData, weight: 700, style: "normal" }],
      headers: { "Cache-Control": OG_CACHE_CONTROL },
    },
  );
}

/* ---------- Faste sider ---------- */

/** Delingsbilleder til de faste sider: /og/<nøgle> */
export const PAGE_CARDS: Record<string, OgCardInput> = {
  forside: {
    emoji: "🌞",
    color: "#ffd23f",
    photo: "/images/site/venskaber-8.jpg",
    eyebrow: "🌞 Venskaber til salg",
    title: "Venskabsbutikken",
    description: "Gaveideer, værtindegaver og venskaber – leveret af Villads Claes",
    badge: "Gaveideer & værtindegaver",
  },
  tjenester: {
    emoji: "🎁",
    color: "#ffd23f",
    photo: "/images/site/venskaber-3.jpg",
    eyebrow: "🎁 Alle venskabstjenester",
    title: "Gaveideer til venner og veninder",
    description: "Digte, lussinger, bænke, gode gerninger og praktisk hjælp",
    badge: "Køb et venskab",
  },
  gaveideer: {
    emoji: "💡",
    color: "#ffd23f",
    photo: "/images/site/venskaber-7.jpg",
    eyebrow: "💡 Gaveideer",
    title: "Gaveideer til venner og værtindegaver",
    description: "Gavekort, kærlighed, oplevelser og små ting, der varmer",
    badge: "Bliv inspireret",
  },
  oplevelser: {
    emoji: "🎡",
    color: "#bde0fe",
    photo: "/images/site/venskaber-4.jpg",
    eyebrow: "🎡 Oplevelser",
    title: "Se venskaberne leve",
    description: "Bænkekortet, himmelglobussen, tankemåleren og mere",
    badge: "Levende venskaber",
  },
  kalender: {
    emoji: "🗓️",
    color: "#cdb4db",
    photo: "/images/site/venskaber-0.jpg",
    eyebrow: "🗓️ Kalender",
    title: "Hvad skal jeg lave? Kom med!",
    description: "Fælles oplevelser: fødselsdage, vandreture, cykelture og picnic",
    badge: "Se kommende events",
  },
  abonnement: {
    emoji: "📉",
    color: "#06d6a0",
    photo: "/images/site/venskaber-5.jpg",
    eyebrow: "📉 Venskabsabonnementet",
    title: "Bevis venskabet – prisen falder",
    description: "Start på 79 kr. om måneden. Bliv ved, og få penge tilbage",
    badge: "Bliv fast ven",
  },
  "om-venskaber": {
    emoji: "🤝",
    color: "#ffd23f",
    photo: "/images/site/venskaber-2.jpg",
    eyebrow: "🤝 Om venskaber",
    title: "Hvorfor sælge venskaber?",
    description: "Vi skal være i hinandens liv. Så meget som muligt",
    badge: "Læs hvorfor",
  },
  "om-villads": {
    emoji: "🙋‍♂️",
    color: "#ffd23f",
    photo: "/images/site/villads.jpg",
    eyebrow: "🙋‍♂️ Om Villads",
    title: "Hvem er Villads Claes?",
    description: "Lærerstuderende, forfatter og professionel ven i Aarhus",
    badge: "Lær mig at kende",
  },
  priser: {
    emoji: "💸",
    color: "#ffd23f",
    eyebrow: "💸 Sådan betaler du",
    title: "Prisen er varenummeret",
    description: "MobilePay, kort eller krypto – betal nemt og få et venskab",
    badge: "Se priserne",
  },
};

/* ---------- Produkter og events ---------- */

export type OgProductInput = {
  name: string;
  tagline: string;
  emoji: string;
  color: string;
  price: number;
  priceKind: string;
  media: { kind: string; url: string; isExample: boolean }[];
  variants: { price: number | null }[];
};

export function productOgCard(p: OgProductInput): OgCardInput {
  const variantPrices = p.variants.map((v) => v.price ?? p.price);
  const from = variantPrices.length ? Math.min(...variantPrices) : p.price;
  const badge =
    p.priceKind === "custom"
      ? "Du vælger beløbet"
      : from != null
        ? `${new Set(variantPrices).size > 1 ? "fra " : ""}${formatKr(from)}`
        : undefined;
  return {
    emoji: p.emoji,
    color: p.color,
    photo: p.media.find((m) => m.kind === "image" && !m.isExample)?.url ?? null,
    eyebrow: `${p.emoji} ${p.tagline}`,
    title: p.name,
    badge,
  };
}

export type OgEventInput = {
  slug: string;
  title: string;
  emoji: string;
  color: string;
  startsAt: Date;
  endsAt: Date;
  location: string;
  price: number;
};

export function eventOgCard(e: OgEventInput, photo?: string | null): OgCardInput {
  const date = e.startsAt.toLocaleDateString("da-DK", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: TZ,
  });
  return {
    emoji: e.emoji,
    color: e.color || "#ffd23f",
    photo: photo ?? null,
    eyebrow: `🗓️ ${date.charAt(0).toUpperCase()}${date.slice(1)}`,
    title: e.title,
    description: e.location ? `📍 ${e.location}` : undefined,
    badge: e.price ? `${formatKr(e.price)} pr. person` : "Gratis",
  };
}

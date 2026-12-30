import type { MetadataRoute } from "next";
import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { getUpcomingEvents } from "@/lib/events";
import { EXPERIENCES } from "@/lib/experience-list";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = SITE_URL;
  const products = await db
    .select({ slug: s.products.slug, updatedAt: s.products.updatedAt })
    .from(s.products)
    .where(eq(s.products.active, true));
  const pages = [
    "",
    "/gaveideer",
    "/tjenester",
    "/oplevelser",
    "/kalender",
    "/abonnement",
    ...EXPERIENCES.map((e) => `/oplevelser/${e.slug}`),
    "/om-venskaber",
    "/priser",
    "/krypto-guide",
    "/om-villads",
    "/bogen",
  ];
  return [
    ...pages.map((p) => ({
      url: `${site}${p}`,
      changeFrequency: "weekly" as const,
      priority: p === "" ? 1 : p === "/gaveideer" || p === "/tjenester" ? 0.9 : 0.7,
    })),
    ...products.map((p) => ({ url: `${site}/tjenester/${p.slug}`, lastModified: p.updatedAt, priority: 0.8 })),
    ...(await getUpcomingEvents()).map((e) => ({ url: `${site}/kalender/${e.slug}`, lastModified: e.updatedAt, priority: 0.7 })),
  ];
}

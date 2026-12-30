import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  const site = SITE_URL;
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/api", "/kurv", "/ordre", "/gave", "/tilmelding", "/vores-venskab"] },
    sitemap: `${site}/sitemap.xml`,
  };
}

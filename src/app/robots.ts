import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";
export default function robots(): MetadataRoute.Robots {
  if (process.env.VERCEL === "1") return { rules: { userAgent: "*", disallow: "/" } };
  // Let crawlers read noindex on private UI routes. Authentication still protects data.
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/"] }, sitemap: `${SITE_URL}/sitemap.xml` };
}

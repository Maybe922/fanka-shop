import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";
import { getSeoProducts } from "@/lib/catalog-seo";
import { reviewsEnabled } from "@/lib/reviews/policy";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (process.env.VERCEL === "1") return [];
  const products = await getSeoProducts();
  return ["/", "/help", ...(reviewsEnabled() ? ["/reviews"] : []), ...products.map((p) => `/products/${p.id}`)].map((path) => ({ url: `${SITE_URL}${path}` }));
}

import { NextRequest, NextResponse } from "next/server";
import { ANALYTICS_PAGES, isAnalyticsBot } from "@/lib/analytics-policy";
import { analyticsIdentity } from "@/lib/analytics-identity";
import { isAdmin } from "@/lib/admin-auth";
import { createServiceClient } from "@/lib/supabase/server";
export const runtime = "nodejs";
const COOKIE = "fanka_visitor";
export async function POST(request: NextRequest) {
  const empty = () => new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  const origin = request.headers.get("origin");
  const allowed = ["https://cngptplus.shop", "https://www.cngptplus.shop"];
  if (process.env.NODE_ENV !== "production") allowed.push(request.nextUrl.origin);
  if (!origin || !allowed.includes(origin) || request.headers.get("sec-fetch-site") === "cross-site") return new NextResponse(null, { status: 403 });
  if (isAnalyticsBot(request.headers.get("user-agent") ?? "")) return empty();
  const secret = process.env.AUTH_RATE_LIMIT_SECRET;
  if (!secret || secret.length < 32) return empty();
  try {
    // Bounded streaming read, including chunked requests with no Content-Length.
    const reader = request.body?.getReader();
    if (!reader) return empty();
    const chunks: Uint8Array[] = []; let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 512) { await reader.cancel(); return new NextResponse(null, { status: 413 }); }
      chunks.push(value);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!body || typeof body.page !== "string" || !Object.hasOwn(ANALYTICS_PAGES, body.page) || typeof body.eventId !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.eventId)) return new NextResponse(null, { status: 400 });
    if (await isAdmin()) return empty();
    const identity = analyticsIdentity(request.cookies.get(COOKIE)?.value, secret);
    const { error } = await createServiceClient().rpc("record_site_visit", { p_event_id: body.eventId, p_visitor_key: identity.key, p_page: body.page });
    if (error) { console.error("Analytics recording unavailable", error.code); return empty(); }
    const response = empty();
    response.cookies.set(COOKIE, identity.cookie, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 90 * 86400,
      ...(origin.endsWith("cngptplus.shop") ? { domain: "cngptplus.shop" } : {}),
    });
    return response;
  } catch { return empty(); }
}

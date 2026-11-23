import { NextRequest } from "next/server";
import { adminEmails, isAdmin } from "@/lib/admin-auth";
import { analyticsDay, shiftAnalyticsDay, validAnalyticsRange } from "@/lib/analytics-policy";
import { createServiceClient } from "@/lib/supabase/server";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!(await isAdmin())) return Response.json({ error: "无权查看统计" }, { status: 403, headers });
  const today = analyticsDay();
  const start = request.nextUrl.searchParams.get("start") ?? shiftAnalyticsDay(today, -6);
  const end = request.nextUrl.searchParams.get("end") ?? today;
  if (!validAnalyticsRange(start, end)) return Response.json({ error: "请选择最近 90 天内的有效日期区间" }, { status: 400, headers });
  const db = createServiceClient();
  // Count orders created in the selected Beijing date range, regardless of payment or cancellation status.
  const [report, orders] = await Promise.all([
    db.rpc("get_site_analytics", { p_start: start, p_end: end, p_admin_emails: adminEmails() }),
    db.from("orders").select("id", { count: "exact", head: true })
      .gte("created_at", `${start}T00:00:00+08:00`)
      .lt("created_at", `${shiftAnalyticsDay(end, 1)}T00:00:00+08:00`),
  ]);
  if (report.error || orders.error || orders.count === null) {
    console.error("Analytics report unavailable", report.error?.code ?? orders.error?.code ?? "ORDER_COUNT_UNAVAILABLE");
    return Response.json({ error: "统计暂时不可用，请稍后刷新" }, { status: 503, headers });
  }
  return Response.json({ ...report.data, orderCount: orders.count }, { headers });
}

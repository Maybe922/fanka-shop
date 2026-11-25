import { trustedClientIp } from "@/lib/auth-email-policy";
import { pickSubscriptionDetails } from "@/lib/subscription-details";

export const runtime = "nodejs";

// POST /api/account-check — 账号检测的在线详情（只读）。
// 浏览器只提交 accessToken 与 Session.account.id；本路由只转发到下面这个固定地址，
// 只返回白名单字段。Token 仅在本次请求的内存里使用：不写日志、不进数据库、不回显。
const UPSTREAM = "https://chatgpt.com/backend-api/accounts/check/v4-2023-04-27";
const MAX_BODY = 16 * 1024;
const WINDOW_MS = 10 * 60_000;
const PER_IP = 6;
const GLOBAL = 150;

const hits = new Map<string, number[]>();
function limited(key: string, max: number, now: number): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= max) { hits.set(key, recent); return true; }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (v.every((t) => now - t >= WINDOW_MS)) hits.delete(k);
  return false;
}

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const origins = new Set([new URL(req.url).origin, "https://cngptplus.shop", "https://www.cngptplus.shop"]);
  if (!origins.has(req.headers.get("origin") ?? "")) return reply({ error: "请求来源无效" }, 403);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return reply({ error: "请求内容过大" }, 413);

  const now = Date.now();
  const ip = trustedClientIp(req.headers) ?? "unknown";
  if (limited(`ip:${ip}`, PER_IP, now) || limited("global", GLOBAL, now)) {
    return reply({ error: "查询太频繁，请几分钟后再试" }, 429);
  }

  let accessToken = "", accountId = "";
  try {
    const text = await req.text();
    if (text.length > MAX_BODY) return reply({ error: "请求内容过大" }, 413);
    const body = JSON.parse(text) as { accessToken?: unknown; accountId?: unknown };
    accessToken = typeof body.accessToken === "string" ? body.accessToken.trim() : "";
    accountId = typeof body.accountId === "string" ? body.accountId.trim() : "";
  } catch {
    return reply({ error: "请求格式不正确" }, 400);
  }
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(accessToken) || accessToken.length > 12_000 || !/^[A-Za-z0-9-]{8,64}$/.test(accountId)) {
    return reply({ error: "登录信息不完整，请重新复制最新 Session" }, 400);
  }

  let upstream: Response;
  try {
    upstream = await fetch(UPSTREAM, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "chatgpt-account-id": accountId,
        Accept: "application/json",
        "User-Agent": "Mozilla/5.0",
      },
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    console.warn("[account-check] upstream unreachable");
    return reply({ error: "暂时连不上 ChatGPT，请稍后再试" }, 502);
  } finally {
    accessToken = "";
  }

  if (upstream.status === 401) return reply({ error: "登录信息已失效，请重新登录 ChatGPT 后复制最新 Session" }, 401);
  if (upstream.status === 429) return reply({ error: "ChatGPT 暂时限制了查询，请稍后再试" }, 503);
  const isJson = (upstream.headers.get("content-type") ?? "").includes("application/json");
  if (!upstream.ok || !isJson) {
    console.warn("[account-check] upstream status", upstream.status);
    return reply({ error: "ChatGPT 暂时没有返回订阅信息" }, 502);
  }

  let data: unknown;
  try { data = await upstream.json(); } catch { return reply({ error: "ChatGPT 返回的内容无法识别" }, 502); }
  const details = pickSubscriptionDetails(data, accountId);
  if (!details) return reply({ error: "没有找到这份 Session 对应的账号，请切换到目标账号后重新复制" }, 404);
  return reply({ details });
}

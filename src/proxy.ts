import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { captureReferral } from "@/lib/referrals/capture";
import { publicEnv } from "@/lib/env";

// Next.js 16：`middleware` 已更名为 `proxy`（文件 src/proxy.ts，默认 Node 运行时）。
// 作用：每次请求刷新买家的 Supabase 会话，并把刷新后的 cookie 写回响应，
// 保证 Server Component 读到的是最新会话。
export async function proxy(request: NextRequest) {
  // Keep signed host-only referral cookies on the canonical storefront host.
  if (request.nextUrl.hostname === "www.cngptplus.shop" && request.nextUrl.searchParams.has("ref")) {
    const canonical = request.nextUrl.clone(); canonical.hostname = "cngptplus.shop";
    return NextResponse.redirect(canonical);
  }
  let response = NextResponse.next({ request });

  // Supabase 未配置时直接放行，避免本地未配好就报错。
  if (!publicEnv.supabaseUrl || !publicEnv.supabaseAnonKey) {
    return response;
  }

  const supabase = createServerClient(
    publicEnv.supabaseUrl,
    publicEnv.supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // 重要：createServerClient 与 getClaims() 之间不要插入其它逻辑，
  // 否则可能导致会话随机掉线（Supabase SSR 官方约定）。
  // getClaims() 照常在过期时刷新会话，但用缓存的 JWKS 在本机验签（项目已启用 ES256 签名密钥），
  // 已登录用户每次请求不再多一次 Supabase Auth 往返；遇到旧的对称密钥令牌会自动回退到 getUser()。
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  // 只支持邮箱验证码登录：有效会话即代表邮箱已验证。
  await captureReferral(request, response, Boolean(claims?.email && !claims.is_anonymous));

  return response;
}

export const config = {
  // 跑在除静态资源/图片外的所有路由上。
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};

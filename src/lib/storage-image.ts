// Supabase Storage 公开图片 → 图片变换接口（按宽度缩放，浏览器支持时自动输出 WebP），
// 原图可能是 1MB 以上的 PNG，缩放后通常只有几十 KB，并由 Supabase CDN 缓存。
// 非 Supabase Storage 的地址（本站相对路径、外链）原样返回。
const OBJECT_PREFIX = "/storage/v1/object/public/";
const RENDER_PREFIX = "/storage/v1/render/image/public/";

function renderUrl(src: string, width: number, quality: number): string | null {
  try {
    const url = new URL(src);
    if (url.protocol !== "https:" || !url.hostname.endsWith(".supabase.co")) return null;
    if (!url.pathname.startsWith(OBJECT_PREFIX)) return null;
    url.pathname = RENDER_PREFIX + url.pathname.slice(OBJECT_PREFIX.length);
    url.searchParams.set("width", String(width));
    url.searchParams.set("quality", String(quality));
    // 只给宽度时必须用 contain：默认的 cover 会保持原图高度并裁掉两侧。
    url.searchParams.set("resize", "contain");
    return url.href;
  } catch {
    return null;
  }
}

export function responsiveStorageImage(
  src: string,
  widths: readonly number[],
  quality = 75,
): { src: string; srcSet?: string } {
  const candidates = widths.map((w) => [w, renderUrl(src, w, quality)] as const);
  if (!candidates.length || candidates.some(([, url]) => !url)) return { src };
  return {
    src: candidates[Math.min(1, candidates.length - 1)][1]!,
    srcSet: candidates.map(([w, url]) => `${url} ${w}w`).join(", "),
  };
}

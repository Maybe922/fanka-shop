import { handleWebhook, loadConfig } from "@/lib/tawk-webhook.mjs";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    return await handleWebhook(request, loadConfig(), undefined, undefined);
  } catch {
    // Never log secrets, Telegram URLs, or the visitor's webhook payload.
    return new Response("Not configured", { status: 503 });
  }
}

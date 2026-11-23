"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { analyticsPage } from "@/lib/analytics-policy";

export function VisitTracker() {
  const pathname = usePathname();
  useEffect(() => {
    const page = analyticsPage(pathname);
    if (!page || navigator.webdriver) return;
    // A delayed visible-page event avoids prerender/prefetch and StrictMode duplicates.
    let timer: ReturnType<typeof setTimeout> | undefined;
    let sent = false;
    const report = () => {
      if (document.visibilityState !== "visible" || sent) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (sent || document.visibilityState !== "visible") return;
        sent = true;
        void fetch("/api/analytics/visit", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ page, eventId: crypto.randomUUID() }),
          credentials: "same-origin", keepalive: true,
        }).catch(() => {}); // Analytics never blocks shopping.
      }, 350);
    };
    report();
    document.addEventListener("visibilitychange", report);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", report); };
  }, [pathname]);
  return null;
}

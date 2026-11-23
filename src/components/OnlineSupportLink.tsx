"use client";

import { MessageCircle } from "lucide-react";

type ChatWindow = Window & {
  Tawk_API?: {
    maximize?: () => void;
    showWidget?: () => void;
  };
};

export function OnlineSupportLink({ onOpen }: { onOpen?: () => void }) {
  return (
    <a
      href="https://tawk.to/chat/6ae83ff5aa86233c321973ca/1k6djjluk"
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 transition-colors hover:bg-surface-secondary"
      onClick={(event) => {
        onOpen?.();
        // Retain a normal chat link while the embedded widget is unavailable.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const chat = (window as ChatWindow).Tawk_API;
        if (typeof chat?.maximize === "function") {
          try {
            chat.showWidget?.();
            chat.maximize();
            event.preventDefault();
          } catch {
            // The link remains usable if the third-party widget fails.
          }
        }
      }}
    >
      <MessageCircle className="h-4 w-4 text-accent" aria-hidden="true" />
      <span className="flex flex-col">
        <span className="text-[13px]">在线客服</span>
        <span className="text-[11px] text-muted">咨询商品 · 订单售后</span>
      </span>
    </a>
  );
}

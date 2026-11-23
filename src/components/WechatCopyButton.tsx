"use client";

import { useState } from "react";
import { Button } from "@heroui/react";
import { Check, Copy, MessageCircle } from "lucide-react";

/** 复制文本，兼容 HTTPS（Clipboard API）与不安全上下文（execCommand 兜底）。 */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 落到下面的兜底
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

type Props = {
  wechat: string;
  variant?: "chip" | "row";
};

/** 微信号「点击复制」标签。桌面用 chip，移动浮层用 row。 */
export function WechatCopyButton({ wechat, variant = "chip" }: Props) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const ok = await copyText(wechat);
    if (!ok) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  if (variant === "row") {
    return (
      <Button
        type="button"
        variant="ghost"
        onPress={handleCopy}
        className="h-auto w-full justify-start gap-2.5 rounded-lg px-2.5 py-2 text-left font-normal"
      >
        <MessageCircle className="h-4 w-4 text-success" />
        <span className="flex flex-col">
          <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
            Wechat · 点击复制
          </span>
          <span aria-live="polite" className="font-mono text-[13px]">
            {copied ? "已复制" : wechat}
          </span>
        </span>
      </Button>
    );
  }

  return (
    <Button
      type="button"
      variant="ghost"
      onPress={handleCopy}
      aria-label="复制微信号"
      className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 font-mono transition-colors hover:border-accent hover:text-accent"
    >
      <MessageCircle className="h-3.5 w-3.5 text-success" />
      <span aria-live="polite">{copied ? "已复制" : wechat}</span>
      {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
    </Button>
  );
}

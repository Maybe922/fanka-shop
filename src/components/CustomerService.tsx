"use client";

import { useState } from "react";
import { Button, Popover } from "@heroui/react";
import { Headphones, Send } from "lucide-react";
import { site } from "@/lib/site";
import { WechatCopyButton } from "@/components/WechatCopyButton";
import { OnlineSupportLink } from "@/components/OnlineSupportLink";

const { telegram, telegramUrl, wechat } = site.support;

/** 所有屏幕尺寸统一使用一个客服入口。 */
export function CustomerService() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Popover isOpen={isOpen} onOpenChange={setIsOpen}>
      <Button
        variant="ghost"
        size="sm"
        className="min-h-10 min-w-0 gap-1.5 rounded-lg px-2 text-xs font-normal text-muted sm:px-2.5"
      >
        <Headphones className="hidden h-4 w-4 sm:block" />
        客服
      </Button>
      <Popover.Content placement="bottom end" className="w-64 max-w-[calc(100vw-2rem)] p-2">
        <Popover.Dialog aria-label="联系客服">
          <OnlineSupportLink onOpen={() => setIsOpen(false)} />
          <WechatCopyButton wechat={wechat} variant="row" />
          <a
            href={telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 transition-colors hover:bg-surface-secondary"
          >
            <Send className="h-4 w-4 text-accent" />
            <span className="flex flex-col">
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
                Telegram
              </span>
              <span className="font-mono text-[13px]">{telegram}</span>
            </span>
          </a>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}

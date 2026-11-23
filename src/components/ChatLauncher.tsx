"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import styles from "./ChatLauncher.module.css";

type ChatAPI = {
  showWidget?: () => void;
  hideWidget?: () => void;
  maximize?: () => void;
  isChatMaximized?: () => boolean;
  onLoad?: () => void;
  onChatMaximized?: () => void;
  onChatMinimized?: () => void;
  onChatHidden?: () => void;
  onChatMessageAgent?: () => void;
};
type ChatWindow = Window & { Tawk_API?: ChatAPI; Tawk_LoadStart?: Date };

/** Keep the service connected; replace only its minimized launcher. */
export function ChatLauncher() {
  const [expanded, setExpanded] = useState(false);
  const [unread, setUnread] = useState(0);
  const link = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const win = window as ChatWindow;
    const api = win.Tawk_API = win.Tawk_API || {};
    api.onLoad = () => {
      if (api.isChatMaximized?.()) setExpanded(true);
      else api.hideWidget?.();
    };
    api.onChatMaximized = () => { setExpanded(true); setUnread(0); };
    api.onChatHidden = () => setExpanded(false);
    api.onChatMinimized = () => {
      api.hideWidget?.();
      setExpanded(false);
      requestAnimationFrame(() => link.current?.focus({ preventScroll: true }));
    };
    api.onChatMessageAgent = () => {
      if (!api.isChatMaximized?.()) setUnread((count) => count + 1);
    };
    if (!document.getElementById("tawk-embed")) {
      win.Tawk_LoadStart = new Date();
      const script = document.createElement("script");
      script.id = "tawk-embed";
      script.async = true;
      script.src = "https://embed.tawk.to/6ae83ff5aa86233c321973ca/1k6djjluk";
      script.charset = "UTF-8";
      script.setAttribute("crossorigin", "*");
      document.head.appendChild(script);
    }
  }, []);

  return (
    <a
      ref={link}
      className={styles.launcher}
      style={expanded ? { display: "none" } : undefined}
      href="https://tawk.to/chat/6ae83ff5aa86233c321973ca/1k6djjluk"
      target="_blank"
      rel="noopener noreferrer"
      aria-label={unread ? `联系客服，${unread}条未读消息` : "联系客服"}
      title="联系客服"
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const api = (window as ChatWindow).Tawk_API;
        if (typeof api?.maximize === "function") {
          try {
            api.showWidget?.();
            api.maximize();
            event.preventDefault();
          } catch { /* Keep the direct chat link usable if the embed fails. */ }
        }
      }}
    >
      <Image src="/images/burger-ai-support.webp" alt="" width={72} height={72} unoptimized />
      {unread > 0 && <span className={styles.badge}>{unread > 9 ? "9+" : unread}</span>}
    </a>
  );
}

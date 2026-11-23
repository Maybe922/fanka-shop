"use client";

import { useSyncExternalStore } from "react";
import { Button } from "@heroui/react";
import { Moon, Sun } from "lucide-react";

type Theme = "light" | "dark";

function subscribeTheme(onStoreChange: () => void): () => void {
  window.addEventListener("themechange", onStoreChange);
  return () => window.removeEventListener("themechange", onStoreChange);
}

function currentTheme(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

/**
 * 深/浅色切换。主题状态存在 <html> 的 class + data-theme 上，
 * 选择持久化到 localStorage（首屏由 layout 里的内联脚本无闪烁恢复）。
 */
export function ThemeToggle() {
  // <html> 是主题状态的真源；useSyncExternalStore 同时提供稳定的 SSR 快照，
  // 避免在 Effect 中同步 setState 造成额外渲染和 lint 错误。
  const theme = useSyncExternalStore<Theme | null>(
    subscribeTheme,
    currentTheme,
    () => null,
  );

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    const el = document.documentElement;
    el.classList.remove("light", "dark");
    el.classList.add(next);
    el.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {
      // 隐私模式等场景写不进去——切换仍生效，只是不记忆
    }
    window.dispatchEvent(new Event("themechange"));
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      className="size-10"
      isIconOnly
      aria-label={theme === "dark" ? "切换到浅色模式" : "切换到深色模式"}
      onPress={toggle}
    >
      {theme === "dark" ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
    </Button>
  );
}

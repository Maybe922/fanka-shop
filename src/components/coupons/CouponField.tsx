"use client";
import { useRef, useState } from "react";
import { Button, Input, Label, TextField } from "@heroui/react";
import { TicketPercent } from "lucide-react";
import type { CouponQuote } from "@/lib/coupons/policy";
import { centsToYuanString } from "@/lib/money";

export function CouponField({ productId, initialCode = "", disabled, onChange, onPendingChange }: {
  productId: string; initialCode?: string; disabled: boolean; onChange: (quote: CouponQuote | null) => void;
  onPendingChange: (pending: boolean) => void;
}) {
  const [code, setCode] = useState(initialCode);
  const [quote, setQuote] = useState<CouponQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef(0);
  function edit(value: string) {
    attempt.current++;
    setCode(value); setQuote(null); onChange(null); setError(""); setBusy(false);
    onPendingChange(!!value.trim());
  }
  async function apply() {
    const current = ++attempt.current;
    setBusy(true); setError(""); onPendingChange(true);
    try {
      const res = await fetch("/api/coupons/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId, code }) });
      const data = await res.json();
      if (current !== attempt.current) return;
      if (!res.ok) throw new Error(data.error ?? "优惠码暂不可用");
      setQuote(data); setCode(data.code); onChange(data); onPendingChange(false);
    } catch (e) {
      if (current === attempt.current) setError(e instanceof Error ? e.message : "网络错误，请重试");
    } finally { if (current === attempt.current) setBusy(false); }
  }
  return <div className="my-5 rounded-2xl border border-border p-4">
    <div className="flex items-end gap-2">
      <TextField value={code} onChange={edit} isDisabled={disabled || busy} className="min-w-0 flex-1">
        <Label className="flex items-center gap-2"><TicketPercent size={16} />优惠码（选填）</Label>
        <Input placeholder="输入优惠码" maxLength={32} autoComplete="off" />
      </TextField>
      <Button variant="secondary" onPress={apply} isDisabled={disabled || busy || !code.trim() || !!quote}>{busy ? "验证中…" : quote ? "已应用" : "应用"}</Button>
    </div>
    {quote && <p className="mt-3 text-sm text-success" role="status">已优惠 ¥{centsToYuanString(quote.discountCents)}，实付 ¥{centsToYuanString(quote.amountCents)}</p>}
    {error && <p className="mt-3 text-sm text-danger" role="alert">{error}</p>}
  </div>;
}

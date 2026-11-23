"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";

export function OrderAccessAction({ tradeOrderId }: { tradeOrderId: string }) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  if (done) return <span role="status" className="text-sm text-muted">客户访问已停用</span>;
  if (!open) return <button type="button" className="whitespace-nowrap rounded-lg border border-danger/30 px-3 py-2 text-sm text-danger hover:bg-danger/10" onClick={() => setOpen(true)}>停用客户访问</button>;
  return (
    <form className="w-80 space-y-3 rounded-xl border border-danger/20 bg-surface p-4" onSubmit={async (event) => {
      event.preventDefault();
      if (pending || !confirmed || !reason.trim()) return;
      setPending(true); setError("");
      try {
        const res = await fetch("/api/admin/orders/disable", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tradeOrderId, reason, confirmed }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "停用失败，请重试");
        setDone(true); router.refresh();
      } catch (err) { setError(err instanceof Error ? err.message : "网络异常，请刷新订单状态后重试"); }
      finally { setPending(false); }
    }}>
      <p className="font-medium">停用这笔订单的客户访问</p>
      <p className="break-all font-mono text-xs">{tradeOrderId}</p>
      <p className="text-xs leading-5 text-muted">客户订单列表将隐藏此订单，旧链接和后续充值将被拦截。后台保留订单与卡密；退款、供应商换卡和新卡入库由你另行处理。</p>
      <label htmlFor={id} className="block text-sm">停用原因</label>
      <textarea id={id} required maxLength={500} disabled={pending} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="例如：客户申请退款，已同意，待联系供应商换卡" className="w-full rounded-lg border border-border p-2 text-sm" rows={3} />
      <label className="flex items-start gap-2 text-xs leading-5"><input type="checkbox" checked={confirmed} disabled={pending} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" />我已核对订单，确认停用客户访问。</label>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={pending || !confirmed || !reason.trim()} className="rounded-lg bg-danger px-3 py-2 text-sm text-white disabled:opacity-40">{pending ? "正在停用…" : "确认停用"}</button>
        <button type="button" disabled={pending} onClick={() => { setOpen(false); setError(""); }} className="rounded-lg border px-3 py-2 text-sm">取消</button>
      </div>
    </form>
  );
}

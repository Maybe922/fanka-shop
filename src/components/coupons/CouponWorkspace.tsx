"use client";
import { useEffect, useState } from "react";
import { Button, Card, Input, Label, ListBox, Select, Switch, TextField } from "@heroui/react";
import { Pencil, Plus, TicketPercent } from "lucide-react";
import { couponSaveInput, type CouponRecord } from "@/lib/coupons/policy";
import { centsToYuanString } from "@/lib/money";

type Product = { id: string; name: string; contact_only: boolean };
function localDate(value: string | null) {
  if (!value) return "";
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function Choice({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { id: string; name: string }[] }) {
  return <Select aria-label={label} value={value} onChange={key => onChange(String(key))}>
    <Label>{label}</Label><Select.Trigger><Select.Value /><Select.Indicator /></Select.Trigger>
    <Select.Popover><ListBox>{options.map(o => <ListBox.Item key={o.id} id={o.id} textValue={o.name}>{o.name}<ListBox.ItemIndicator /></ListBox.Item>)}</ListBox></Select.Popover>
  </Select>;
}
function Editor({ existing, products, onSaved, onCancel }: { existing: CouponRecord | null; products: Product[]; onSaved: () => void; onCancel: () => void }) {
  const [kind, setKind] = useState(existing?.kind ?? "fixed");
  const [product, setProduct] = useState(existing?.product_id ?? "all");
  const [enabled, setEnabled] = useState(existing?.enabled ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const str = (key: string) => String(form.get(key) ?? "");
    const start = str("start"), end = str("end");
    const parsed = couponSaveInput.safeParse({
      ...(existing ? { id: existing.id } : {}), code: existing?.code ?? str("code"), kind,
      value: kind === "fixed" ? Math.round(Number(str("value")) * 100) : Number(str("value")),
      min_amount_cents: Math.round(Number(str("minimum")) * 100), product_id: product === "all" ? null : product,
      starts_at: start ? new Date(start).toISOString() : null, ends_at: end ? new Date(end).toISOString() : null, enabled,
    });
    if (!parsed.success) { setError("请检查填写内容：优惠码为 4–32 位字母、数字、下划线或短横线；减免比例为 1–99；结束时间须晚于开始时间。"); return; }
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/admin/coupons", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "保存失败");
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : "网络错误，请重试"); }
    finally { setBusy(false); }
  }
  return <Card className="p-5 sm:p-6"><h2 className="text-lg font-semibold">{existing ? `编辑 ${existing.code}` : "新建优惠码"}</h2>
    <form onSubmit={save} className="mt-5"><fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
      <TextField name="code" isRequired isReadOnly={!!existing} defaultValue={existing?.code ?? ""}><Label>优惠码</Label><Input placeholder="例如 WELCOME10" maxLength={32} autoComplete="off" pattern="[A-Za-z0-9][A-Za-z0-9_-]{3,31}" /></TextField>
      <Choice label="优惠方式" value={kind} onChange={v => setKind(v as "fixed" | "percent")} options={[{ id: "fixed", name: "固定减免（元）" }, { id: "percent", name: "按比例减免（%）" }]} />
      <TextField key={kind} name="value" type="number" isRequired defaultValue={existing?.kind === kind ? String(kind === "fixed" ? existing.value / 100 : existing.value) : ""}>
        <Label>{kind === "fixed" ? "减免金额（元）" : "减免比例（%，填 10 即九折）"}</Label><Input min={kind === "fixed" ? "0.01" : "1"} max={kind === "fixed" ? "1000000" : "99"} step={kind === "fixed" ? "0.01" : "1"} placeholder={kind === "fixed" ? "10.00" : "10"} />
      </TextField>
      <TextField name="minimum" type="number" defaultValue={String((existing?.min_amount_cents ?? 0) / 100)}><Label>最低消费（元，0 表示不限）</Label><Input min="0" max="1000000" step="0.01" /></TextField>
      <div className="sm:col-span-2"><Choice label="适用商品" value={product} onChange={setProduct} options={[{ id: "all", name: "全部在线商品" }, ...products.filter(p => !p.contact_only || p.id === existing?.product_id)]} /></div>
      <TextField name="start" defaultValue={localDate(existing?.starts_at ?? null)}><Label>开始时间（选填）</Label><Input type="datetime-local" /></TextField>
      <TextField name="end" defaultValue={localDate(existing?.ends_at ?? null)}><Label>结束时间（选填）</Label><Input type="datetime-local" /></TextField>
      <p className="text-xs text-muted sm:col-span-2">时间按当前设备时区显示。留空表示不限；每笔订单可用一个码，有效期内可重复使用。优惠后最低支付 ¥0.01。</p>
      <Switch isSelected={enabled} onChange={setEnabled}><Switch.Content><Switch.Control><Switch.Thumb /></Switch.Control><Label>启用优惠码</Label></Switch.Content></Switch>
    </fieldset>
      {error && <p className="mt-4 text-sm text-danger" role="alert">{error}</p>}
      <div className="mt-5 flex gap-2"><Button type="submit" isDisabled={busy}>{busy ? "保存中…" : "保存优惠码"}</Button><Button variant="ghost" isDisabled={busy} onPress={onCancel}>取消</Button></div>
    </form>
  </Card>;
}
export function CouponWorkspace({ products }: { products: Product[] }) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const update = () => setNow(Date.now());
    update(); const timer = setInterval(update, 30000); return () => clearInterval(timer);
  }, []);
  const [items, setItems] = useState<CouponRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<CouponRecord | null | undefined>(undefined);
  const [busyId, setBusyId] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true); setError("");
      try {
        const res = await fetch(`/api/admin/coupons?page=${page}`, { cache: "no-store", signal: controller.signal });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "加载失败");
        setItems(data.items); setTotal(data.total);
      } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "网络错误"); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    load(); return () => controller.abort();
  }, [page, revision]);
  async function toggle(c: CouponRecord) {
    setBusyId(c.id); setError(""); setNotice("");
    try {
      const res = await fetch("/api/admin/coupons", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, enabled: !c.enabled }) });
      const data = await res.json(); if (!res.ok) throw new Error(data.error ?? "操作失败");
      setNotice(`${c.code} 已${c.enabled ? "停用" : "启用"}`); setRevision(n => n + 1);
    } catch (e) { setError(e instanceof Error ? e.message : "网络错误"); }
    finally { setBusyId(null); }
  }
  return <section className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-2xl font-semibold">优惠码</h1><p className="mt-2 text-sm text-muted">设置专属优惠，在结算时自动减免。</p></div><Button onPress={() => { setEditing(null); setNotice(""); }}><Plus size={16} />新建优惠码</Button></div>
    {notice && <p role="status" className="text-sm text-success">{notice}</p>}
    {editing !== undefined && <Editor key={editing?.id ?? "new"} existing={editing} products={products} onCancel={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); setPage(1); setRevision(n => n + 1); setNotice("优惠码已保存，买家可在结算页输入使用。"); }} />}
    {error && <Card className="p-5"><p role="alert" className="text-sm text-danger">{error}</p><Button variant="ghost" size="sm" onPress={() => setRevision(n => n + 1)}>重新加载</Button></Card>}
    {loading ? <p className="py-8 text-center text-sm text-muted" role="status">正在加载优惠码…</p> : !error && !items.length ? <Card className="items-center gap-3 p-10 text-center"><TicketPercent className="text-accent" size={32} /><h2 className="font-semibold">创建你的第一个优惠码</h2><p className="text-sm text-muted">例如 WELCOME10，减免 10 元或 10%。</p><Button variant="secondary" onPress={() => setEditing(null)}>新建优惠码</Button></Card> : !error && <div className="grid gap-4 xl:grid-cols-2">{items.map(c => {
      const status = !c.enabled ? "已停用" : c.ends_at && Date.parse(c.ends_at) <= now ? "已过期" : c.starts_at && Date.parse(c.starts_at) > now ? "未开始" : "生效中";
      return <Card key={c.id} className="gap-4 p-5"><div className="flex flex-wrap items-center justify-between gap-2"><span className="break-all font-mono text-lg font-semibold">{c.code}</span><span className="rounded-full bg-default px-3 py-1 text-xs">{status}</span></div>
        <p className="text-2xl font-semibold">{c.kind === "fixed" ? `减 ¥${centsToYuanString(c.value)}` : `减免 ${c.value}%`}<span className="ml-2 text-xs font-normal text-muted">{c.min_amount_cents ? `满 ¥${centsToYuanString(c.min_amount_cents)} 可用` : "无最低消费"}</span></p>
        <div className="space-y-1 text-xs leading-5 text-muted"><p>适用：{c.product_id ? products.find(p => p.id === c.product_id)?.name ?? "指定商品" : "全部在线商品"}</p><p>{c.starts_at ? new Date(c.starts_at).toLocaleString("zh-CN") : "不限开始时间"} — {c.ends_at ? new Date(c.ends_at).toLocaleString("zh-CN") : "长期有效"}</p><p>已付款使用 {c.paid_uses} 次 · 累计优惠 ¥{centsToYuanString(c.total_discount_cents)}</p></div>
        <div className="flex flex-wrap gap-2 border-t border-border pt-3"><Button size="sm" variant="secondary" onPress={() => setEditing(c)}><Pencil size={14} />编辑</Button><Button size="sm" variant="ghost" isDisabled={busyId === c.id} onPress={() => toggle(c)}>{busyId === c.id ? "处理中…" : c.enabled ? "停用" : "启用"}</Button></div>
      </Card>;
    })}</div>}
    {total > 20 && <div className="flex items-center justify-center gap-4 text-sm"><Button size="sm" variant="ghost" isDisabled={page <= 1 || loading} onPress={() => setPage(n => n - 1)}>上一页</Button><span>{page} / {Math.ceil(total / 20)}</span><Button size="sm" variant="ghost" isDisabled={page >= Math.ceil(total / 20) || loading} onPress={() => setPage(n => n + 1)}>下一页</Button></div>}
    <p className="text-xs leading-6 text-muted">修改或停用仅影响新订单；已创建订单保留原优惠金额。优惠码名称保存后不可修改，可停用后新建。</p>
  </section>;
}

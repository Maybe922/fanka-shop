"use client";

import { useState } from "react";
import type { AdminCard, ProductWithStock } from "@/lib/types";
import { AdminProductCard } from "./AdminProductCard";
import { NewProductForm } from "./NewProductForm";

function groupOf(p: ProductWithStock) {
  if (/支付联调测试|非正式商品/.test(p.name)) return "test";
  if (!p.is_active) return "inactive";
  return p.contact_only ? "contact" : "active";
}
const groups = [["all", "全部"], ["active", "自动发卡"], ["contact", "客服定制"], ["inactive", "已下架"], ["test", "测试商品"]];
export function InventoryWorkspace({ products, cards, initialProduct }: { products: ProductWithStock[]; cards: AdminCard[]; initialProduct?: string }) {
  const [selected, setSelected] = useState(initialProduct ?? products.find(p => groupOf(p) === "active")?.id ?? products[0]?.id);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [lowOnly, setLowOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const product = products.find(p => p.id === selected) ?? products[0];
  const low = (p: ProductWithStock) => groupOf(p) === "active" && p.stock <= 3;
  const visible = products.filter(p => (filter === "all" || groupOf(p) === filter) && (!lowOnly || low(p)) && p.name.toLowerCase().includes(search.trim().toLowerCase()));
  const auto = products.filter(p => groupOf(p) === "active");
  return <section aria-label="商品与进货" className="space-y-6">
    <div><h1 className="text-2xl font-semibold tracking-tight">商品与进货</h1><p className="mt-2 text-sm text-muted">选择商品，粘贴卡密，核对后批量入库。</p></div>
    <div className="grid grid-cols-3 gap-3">
      {[["在售自动发卡", auto.length], ["可售卡密", auto.reduce((n,p) => n+p.stock,0)], ["待补货商品", products.filter(low).length]].map(([label,n]) => <div key={label} className="rounded-2xl border border-border bg-surface p-4"><p className="text-xs text-muted">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{n}</p></div>)}
    </div>
    <NewProductForm />
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(260px,0.8fr)_minmax(0,1.4fr)]">
      <section aria-label="商品列表" className="min-w-0 rounded-3xl border border-border bg-surface p-4">
        <label className="sr-only" htmlFor="product-search">搜索商品</label>
        <input id="product-search" value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索商品名称…" className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-accent" />
        <div className="my-3 flex flex-wrap gap-1.5">{groups.map(([id,label]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={`rounded-lg px-2.5 py-2 text-xs ${filter === id ? "bg-accent text-accent-foreground" : "bg-default/50 text-muted"}`}>{label} {id === "all" ? products.length : products.filter(p => groupOf(p) === id).length}</button>)}</div>
        <label className="mb-3 flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={lowOnly} onChange={e => setLowOnly(e.target.checked)} />只看待补货（在售库存 ≤ 3）</label>
        <div className="max-h-[580px] space-y-2 overflow-y-auto pr-1">
          {visible.map(p => <button key={p.id} type="button" disabled={busy && selected !== p.id} aria-pressed={product?.id === p.id} onClick={() => setSelected(p.id)} className={`w-full rounded-2xl border p-4 text-left transition-colors disabled:opacity-40 ${product?.id === p.id ? "border-accent bg-accent/5" : "border-transparent hover:bg-default/40"}`}>
            <span className="block text-sm font-semibold">{p.name}</span>
            <span className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted"><span>库存 <b className={low(p) ? "text-warning" : "text-foreground"}>{p.stock}</b></span><span>已售 {p.sold}</span><span>{p.is_active ? (p.contact_only ? "客服定制" : "已上架") : "已下架"}</span>{low(p) && <span className="rounded bg-warning/10 px-1.5 py-0.5 text-warning">{p.stock === 0 ? "缺货" : "待补货"}</span>}</span>
          </button>)}
          {!visible.length && <p className="p-6 text-center text-sm text-muted">没有符合条件的商品</p>}
        </div>
        {busy && <p className="mt-3 text-xs text-muted">请先完成或清空当前进货内容，再切换商品。</p>}
      </section>
      {product ? <AdminProductCard key={product.id} product={product} cards={cards.filter(c => c.product_id === product.id)} onBusyChange={setBusy} /> : <p className="p-8 text-sm text-muted">先新增一个商品，再开始进货。</p>}
    </div>
  </section>;
}

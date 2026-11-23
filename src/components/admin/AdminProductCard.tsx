"use client";

import { useState, useCallback } from "react";
import { Button, Input, Label, Switch, TextArea, TextField } from "@heroui/react";
import { updateProduct, deleteProduct } from "@/app/admin/actions";
import { centsToYuanString } from "@/lib/money";
import type { ProductWithStock, AdminCard } from "@/lib/types";
import { CardRow } from "./CardRow";
import { StockForm } from "./StockForm";

export function AdminProductCard({ product, cards, onBusyChange }: {
  product: ProductWithStock; cards: AdminCard[]; onBusyChange: (busy: boolean) => void;
}) {
  const [tab, setTab] = useState("stock");
  const [cardFilter, setCardFilter] = useState("unsold");
  const handleBusyChange = useCallback((value: boolean) => { onBusyChange(value); }, [onBusyChange]);
  const unsold = cards.filter(c => c.status === "unsold");
  const reserved = cards.filter(c => c.status === "reserved");
  function changeTab(next: string) {
    setTab(next);
  }
  return <section aria-label="商品工作台" className="min-w-0 rounded-3xl border border-border bg-surface p-5 sm:p-6">
    <div className="border-b border-border pb-5">
      <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-semibold">{product.name}</h2><span className="shrink-0 text-sm text-muted">¥{centsToYuanString(product.price_cents)}</span></div>
      <p className="mt-2 text-xs text-muted">{product.is_active ? "已上架" : "已下架"} · {product.contact_only ? "客服定制" : "自动发卡"}</p>
      <div className="mt-5 grid grid-cols-3 gap-3">
        {[ ["可售库存", product.stock], ["待支付占用", reserved.length], ["累计已售", product.sold] ].map(([label, value]) => <div key={label} className="rounded-2xl bg-default/50 px-3 py-3"><p className="text-xs text-muted">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p></div>)}
      </div>
    </div>
    <div className="my-5 flex gap-1 rounded-xl bg-default/50 p-1" role="tablist" aria-label="商品操作">
      {[["stock", "进货入库"], ["cards", "卡密管理"], ["edit", "编辑商品"]].map(([value,label]) => <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => changeTab(value)} className={`flex-1 rounded-lg px-2 py-2.5 text-sm transition-colors disabled:opacity-40 ${tab === value ? "bg-surface font-semibold text-accent shadow-sm" : "text-muted hover:text-foreground"}`}>{label}</button>)}
    </div>
    <div hidden={tab !== "stock"}>
      {(!product.is_active || product.contact_only) && <p className="mb-4 rounded-xl bg-warning/10 p-3 text-xs text-warning">{product.contact_only ? "该商品通过客服购买，入库不会自动切换为自动发卡。" : "该商品已下架，入库不会自动上架。"} 可在「编辑商品」中调整。</p>}
      <StockForm productId={product.id} productName={product.name} onBusyChange={handleBusyChange} />
    </div>
    {tab === "edit" && <div>
          <form action={updateProduct} className="grid grid-cols-2 gap-4">
            <input type="hidden" name="id" value={product.id} />
            <TextField
              name="name"
              defaultValue={product.name}
              isRequired
              className="col-span-2"
            >
              <Label>名称</Label>
              <Input />
            </TextField>
            <TextField
              name="description"
              defaultValue={product.description ?? ""}
              className="col-span-2"
            >
              <Label>简介</Label>
              <TextArea rows={2} />
            </TextField>
            <TextField
              name="imageUrl"
              type="url"
              defaultValue={product.image_url ?? ""}
              className="col-span-2"
            >
              <Label>商品图片链接（http(s) 开头，可留空）</Label>
              <Input placeholder="https://example.com/cover.png" />
            </TextField>
            {product.image_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={product.image_url}
                alt="当前图片"
                className="col-span-2 h-20 w-auto rounded-lg border border-border object-cover"
              />
            )}
            <TextField
              name="usageNotes"
              defaultValue={product.usage_notes ?? ""}
              className="col-span-2"
            >
              <Label>使用说明 / 教程（买家付款后在订单页看到，支持换行）</Label>
              <TextArea
                rows={5}
                className="font-mono"
                placeholder={
                  "示例：\n1. 前往充值站 https://...\n2. 输入卡密与 Token\n3. 一键充值到你的账号\n\n如遇问题联系客服。"
                }
              />
            </TextField>
            <TextField
              name="priceYuan"
              type="number"
              defaultValue={centsToYuanString(product.price_cents)}
              isRequired
            >
              <Label>价格（元）</Label>
              <Input step="0.01" min="0" />
            </TextField>
            <TextField
              name="sortOrder"
              type="number"
              defaultValue={String(product.sort_order)}
            >
              <Label>排序</Label>
              <Input />
            </TextField>
            {/* Switch.Content（SwitchButton）才是可点击区域，Control 必须放进去 */}
            <Switch
              name="isActive"
              defaultSelected={product.is_active}
              className="col-span-2"
            >
              <Switch.Content>
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
                <Label>上架（前台可见并可购买）</Label>
              </Switch.Content>
            </Switch>
            <Switch
              name="contactOnly"
              defaultSelected={product.contact_only}
              className="col-span-2"
            >
              <Switch.Content>
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
                <Label>
                  联系客服购买（不走自动发卡：前台不置灰、点「联系购买」弹微信二维码）
                </Label>
              </Switch.Content>
            </Switch>
            <Button type="submit" variant="primary" className="col-span-2">
              保存修改
            </Button>
          </form>


      <details className="mt-6 border-t border-border pt-4"><summary className="cursor-pointer text-sm text-muted">删除商品</summary>
        <p className="my-3 text-xs text-muted">暂停售卖建议使用下架。删除会移除商品及其库存，无法撤销。</p>
        <form action={deleteProduct} onSubmit={e => { if (!window.confirm(`确认删除「${product.name}」及其库存？建议优先下架，删除无法撤销。`)) e.preventDefault(); }}><input type="hidden" name="id" value={product.id} /><Button type="submit" variant="danger-soft" size="sm">删除商品</Button></form>
      </details>
    </div>}
    {tab === "cards" && <div>
      <div className="mb-4 flex gap-2">{[["unsold", `可售 ${unsold.length}`], ["reserved", `占用中 ${reserved.length}`]].map(([value,label]) => <button key={value} type="button" onClick={() => setCardFilter(value)} aria-pressed={cardFilter === value} className={`rounded-full border px-3 py-1.5 text-sm ${cardFilter === value ? "border-accent text-accent" : "border-border text-muted"}`}>{label}</button>)}</div>
      <ul className="max-h-[32rem] space-y-3 overflow-y-auto">{(cardFilter === "unsold" ? unsold : reserved).map(card => <CardRow key={card.id} card={card} />)}</ul>
      {(cardFilter === "unsold" ? unsold : reserved).length === 0 && <p className="py-8 text-center text-sm text-muted">{cardFilter === "unsold" ? "暂无可售卡密，点击「进货入库」补货。" : "没有待支付占用的卡密。"}</p>}
      <p className="mt-4 text-xs leading-6 text-muted">占用中的卡密等待订单付款或超时释放。已售记录请到「订单管理」查看。</p>
    </div>}
  </section>;
}

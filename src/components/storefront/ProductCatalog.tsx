"use client";

import { useState } from "react";
import { Button, SearchField, Tabs } from "@heroui/react";
import { PackageOpen, Search, SearchX } from "lucide-react";
import { ProductCard } from "@/components/ProductCard";
import type { PublicProduct } from "@/lib/types";

const categories = [
  { id: "all", label: "全部商品" },
  { id: "self", label: "自助购买" },
  { id: "contact", label: "客服定制" },
] as const;

export function ProductCatalog({ products }: { products: PublicProduct[] }) {
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const normalized = query.trim().toLocaleLowerCase();
  const filtered = products.filter((product) =>
    (category === "all" || (category === "contact" ? product.contact_only : !product.contact_only)) &&
    `${product.name} ${product.description ?? ""}`.toLocaleLowerCase().includes(normalized),
  );

  return (
    <Tabs selectedKey={category} onSelectionChange={(key) => setCategory(String(key))} className="gap-0">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <Tabs.ListContainer className="min-w-0">
          <Tabs.List aria-label="商品购买方式" className="rounded-xl border border-border bg-surface-secondary/60 p-1">
            {categories.map(({ id, label }) => (
              <Tabs.Tab key={id} id={id} className="h-9 rounded-lg px-4 text-xs">
                {label}<Tabs.Indicator className="rounded-lg shadow-sm" />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
        <SearchField aria-label="搜索商品" value={query} onChange={setQuery} className="w-full sm:w-64">
          <SearchField.Group className="h-11 rounded-xl border border-border bg-surface shadow-none">
            <SearchField.SearchIcon><Search aria-hidden="true" /></SearchField.SearchIcon>
            <SearchField.Input placeholder="搜索商品或套餐…" className="text-sm" />
            <SearchField.ClearButton aria-label="清除搜索" />
          </SearchField.Group>
        </SearchField>
      </div>
      <p role="status" className="sr-only">找到 {filtered.length} 款商品</p>
      {categories.map(({ id }) => (
        <Tabs.Panel key={id} id={id} className="p-0 outline-offset-4">
          {filtered.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((product, index) => <ProductCard key={product.id} product={product} priority={index < 3} />)}
            </div>
          ) : (
            <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface px-6 py-12 text-center">
              {products.length ? <SearchX size={28} className="mb-4 text-muted" aria-hidden="true" /> : <PackageOpen size={28} className="mb-4 text-muted" aria-hidden="true" />}
              <h3 className="text-sm font-medium">{products.length ? "没有找到匹配的商品" : "商品正在准备中"}</h3>
              <p className="mt-2 text-xs leading-6 text-muted">{products.length ? "试试其他关键词，或查看全部商品。" : "暂时没有在售商品，请稍后再来看看。"}</p>
              {products.length > 0 && <Button variant="secondary" size="sm" className="mt-5" onPress={() => { setQuery(""); setCategory("all"); }}>查看全部商品</Button>}
            </div>
          )}
        </Tabs.Panel>
      ))}
    </Tabs>
  );
}

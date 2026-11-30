"use client";

import { useState } from "react";
import { Button, SearchField, Tabs } from "@heroui/react";
import { PackageOpen, Search, SearchX } from "lucide-react";
import { ProductCard } from "@/components/ProductCard";
import type { PublicProduct } from "@/lib/types";

// 首页目录按产品线分组：按商品名关键词归类，后台新建的「Gemini …」「ChatGPT …」商品会自动进对应目录；
// 都不匹配的归到「其他」。没有商品的目录不显示。
const productLines = [
  { id: "chatgpt", label: "ChatGPT", match: /chat\s*gpt|\bgpt\b/i },
  { id: "gemini", label: "Gemini", match: /gemini/i },
  { id: "sms", label: "短信接码", match: /接码|短信/ },
] as const;

function productLine(product: PublicProduct): string {
  return productLines.find(({ match }) => match.test(product.name))?.id ?? "other";
}

export function ProductCatalog({ products }: { products: PublicProduct[] }) {
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const normalized = query.trim().toLocaleLowerCase();
  const lineOf = new Map(products.map((product) => [product.id, productLine(product)]));
  const categories = [
    { id: "all", label: "全部商品", count: products.length },
    ...[...productLines, { id: "other", label: "其他" }].map(({ id, label }) => ({
      id, label, count: products.filter((product) => lineOf.get(product.id) === id).length,
    })).filter(({ count }) => count > 0),
  ];
  const filtered = products.filter((product) =>
    (category === "all" || lineOf.get(product.id) === category) &&
    `${product.name} ${product.description ?? ""}`.toLocaleLowerCase().includes(normalized),
  );

  return (
    <Tabs selectedKey={category} onSelectionChange={(key) => setCategory(String(key))} className="gap-0">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <Tabs.ListContainer className="min-w-0">
          <Tabs.List aria-label="商品目录" className="rounded-[10px] bg-default p-1">
            {categories.map(({ id, label, count }) => (
              <Tabs.Tab key={id} id={id} className="h-8 whitespace-nowrap rounded-md px-3 text-xs sm:px-4">
                {label}{" "}<span className="ml-1 font-mono text-[10px] text-muted">{count}</span><Tabs.Indicator className="rounded-md" />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
        <SearchField aria-label="搜索商品" value={query} onChange={setQuery} className="w-full sm:w-64">
          <SearchField.Group className="h-11 rounded-xl border border-border bg-surface">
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

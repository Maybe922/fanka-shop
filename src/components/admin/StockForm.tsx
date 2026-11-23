"use client";

import { useActionState, useState, useEffect } from "react";
import { Button, Spinner } from "@heroui/react";
import { addCards, type CardActionState } from "@/app/admin/actions";
import { parseStockImport, STOCK_IMPORT_MAX_BYTES } from "@/lib/stock-import";

export function StockForm({ productId, productName, onBusyChange }: {
  productId: string; productName: string; onBusyChange?: (busy: boolean) => void;
}) {
  const [text, setText] = useState("");
  const [review, setReview] = useState(false);
  const [fileError, setFileError] = useState("");
  const [state, action, pending] = useActionState<CardActionState | null, FormData>(async (prev, data) => {
    const result = await addCards(prev, data);
    if (result.ok) { setText(""); setReview(false); }
    return result;
  }, null);
  const parsed = parseStockImport(text);
  useEffect(() => { onBusyChange?.(pending || text.length > 0); }, [pending, text, onBusyChange]);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="productId" value={productId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="font-semibold">批量进货</h3><p className="mt-1 text-xs text-muted">每行一张卡密，最多 500 行。空行和本次重复项会自动去除。</p></div>
        <label className={`cursor-pointer rounded-xl border border-border px-3 py-2 text-sm ${pending ? "pointer-events-none opacity-50" : "hover:bg-default"}`}>
          导入 TXT
          <input type="file" accept=".txt,text/plain" className="sr-only" aria-label="导入 TXT 卡密文件" disabled={pending} onChange={async e => {
            const file = e.target.files?.[0]; e.target.value = "";
            if (!file) return;
            if (file.size > STOCK_IMPORT_MAX_BYTES) { setFileError("文件不能超过 200 KB"); return; }
            try { const content = await file.text(); setText(content); setFileError(""); setReview(false); }
            catch { setFileError("文件读取失败，请重新选择 TXT 文件"); }
          }} />
        </label>
      </div>
      <div>
        <label htmlFor={`stock-${productId}`} className="mb-2 block text-sm font-medium">粘贴卡密</label>
        <textarea id={`stock-${productId}`} name="secrets" value={text} disabled={pending} rows={9} spellCheck={false} autoComplete="off"
          onChange={e => { setText(e.target.value); setReview(false); setFileError(""); }}
          placeholder={"在这里粘贴采购到的卡密，每行一个\nCARD-AAAA-1111\nCARD-BBBB-2222"}
          className="w-full resize-y rounded-2xl border border-border bg-background p-4 font-mono text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/15" />
        <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-muted">
          <span>识别到 <b className="text-foreground">{parsed.secrets.length}</b> 张 · 本次重复 {parsed.duplicates} 行</span>
          <button type="button" disabled={pending || !text} className="hover:text-foreground disabled:opacity-40" onClick={() => { setText(""); setReview(false); }}>清空</button>
        </div>
      </div>
      {(parsed.error || fileError) && <p role="alert" className="text-sm text-danger">{fileError || parsed.error}</p>}
      {review && <div className="rounded-2xl border border-accent/25 bg-accent/5 p-4 text-sm" role="status">
        <p>入库商品：<strong>{productName}</strong></p>
        <p className="mt-2">本次提交 <strong>{parsed.secrets.length}</strong> 张卡密。历史重复卡密将由系统跳过，以入库结果为准。</p>
      </div>}
      <div className="flex flex-wrap items-center gap-3">
        {review ? <><Button key="confirm-import" type="submit" name="confirmImport" value="yes" variant="primary" isDisabled={pending || !parsed.secrets.length || !!parsed.error}>{pending && <Spinner size="sm" color="current" />}{pending ? "正在入库…" : `确认入库 ${parsed.secrets.length} 张`}</Button><Button type="button" variant="ghost" isDisabled={pending} onPress={() => setReview(false)}>返回修改</Button></>
        : <Button key="review-import" type="button" variant="primary" isDisabled={!parsed.secrets.length || !!parsed.error || !!fileError} onPress={() => setReview(true)}>核对进货 →</Button>}
      </div>
      {state && <p role="status" className={`rounded-xl p-3 text-sm ${state.ok ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>{state.message}</p>}
    </form>
  );
}

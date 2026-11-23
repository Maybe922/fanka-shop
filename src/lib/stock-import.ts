// Shared client preview and server validation. Never log card contents.
export const STOCK_IMPORT_MAX_BYTES = 200_000;
export const STOCK_IMPORT_MAX_CARDS = 500;

export function parseStockImport(raw: string) {
  if (new TextEncoder().encode(raw).length > STOCK_IMPORT_MAX_BYTES) {
    return { secrets: [] as string[], duplicates: 0, error: "单次文件或文本不能超过 200 KB" };
  }
  const lines = raw.replace(/^\uFEFF/, "").split(/\r\n?|\n/).map(s => s.trim()).filter(Boolean);
  if (lines.length > STOCK_IMPORT_MAX_CARDS) {
    return { secrets: [] as string[], duplicates: 0, error: "单次最多导入 500 行卡密，请分批进货" };
  }
  const secrets = [...new Set(lines)];
  return { secrets, duplicates: lines.length - secrets.length, error: "" };
}

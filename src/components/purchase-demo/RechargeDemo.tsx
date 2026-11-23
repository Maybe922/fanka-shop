"use client";

import { PurchaseDemo } from "./PurchaseDemo";

// Keep existing entry points on the same complete tutorial.
export function RechargeDemo({ featured = false }: { featured?: boolean }) {
  return <PurchaseDemo compact={!featured} compactLabel="购买充值完整教程"/>;
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { reserveOrder } from "../src/lib/reserve-order.ts";

function loadModule(path, imports) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("require", "exports", outputText)((id) => {
    assert.ok(id in imports, `Unexpected dependency: ${id}`);
    return imports[id];
  }, exports);
  return exports;
}

const CARD_PRODUCT = "3765c68f-93ff-4e73-b14c-0d5fe1c8f866"; // allowlisted: buyer sees the delivered account
const PRO_PRODUCT = "43d4b7e5-b118-48e9-b53e-7c3921ac9dcc"; // not allowlisted: 客服代充

function orderScenario({ productId = CARD_PRODUCT, status = "pending", overdue = false, paid = false, buyer = "buyer", cardOwner = "order", deliveryError = false, onsiteRecharge = false, channelEnabled = true, stockOut = false, redeemed = false, ledgerError = false, onsiteSms = false, smsReceived = false } = {}) {
  let order = {
    id: "order", status, payment_method: "wechat", card_id: status === "expired" || stockOut ? null : "card",
    product_id: productId, trade_order_id: "trade", user_id: "buyer",
    expires_at: new Date(Date.now() + (overdue ? -60000 : 60000)).toISOString(),
  };
  const calls = [];
  const supabase = {
    from(table) {
      const filters = {};
      let columns;
      return {
        select(value) { columns=value; return this; },
        eq(key, value) { filters[key] = value; return this; },
        async single() {
          calls.push(`read:${table}`);
          if (table === "orders") return { data: { ...order } };
          if (table === "cards") {
            if (onsiteRecharge || redeemed || onsiteSms || productId !== CARD_PRODUCT) assert.equal(columns, "id", "Do not even select the secret for non-card products");
            assert.equal(filters.status, "sold");
            assert.equal(filters.order_id, order.id);
            assert.equal(filters.product_id, order.product_id);
            return { data: cardOwner === filters.order_id ? (columns === "id" ? {id:"card"} : {id:"card",secret:"TEST_SECRET"}) : null };
          }
          return { data: { name: "Test product" } };
        },
      };
    },
    async rpc(name) {
      calls.push(name);
      if (name === "deliver_order") {
        if (deliveryError) return { error: { message: "test delivery failure" } };
        order = { ...order, status: "paid", card_id: "card" };
      }
      if (name === "expire_stale_orders") order = { ...order, status: "expired", card_id: null };
      return { error: null };
    },
  };
  const route = loadModule("../src/app/api/orders/[id]/route.ts", {
    "@/lib/sms/policy": {isSmsProduct:()=>onsiteSms},
    "@/lib/delivery": loadModule("../src/lib/delivery.ts", {
      "server-only": {},
      "@/lib/sms/policy": { isSmsProduct: () => onsiteSms },
      "@/lib/recharge/server": { rechargeProducts: () => onsiteRecharge ? {[productId]:"chatgpt_card"} : {} },
    }),
    "@/lib/sms/server": {receivedSmsIds:async()=>new Set(smsReceived?["order"]:[])},
    "next/server": { after() {} },
    "@/lib/supabase/server": { createServiceClient: () => supabase },
    "@/lib/supabase/auth-server": { getBuyer: async () => buyer ? { id: buyer } : null },
    "@/lib/xunhupay": { queryXunhuOrder: async () => { calls.push("query-payment"); return { paid }; } },
    "@/lib/alert": { notifyStockOutIfNeeded: async () => {}, notifyProductSoldOutIfNeeded: async () => {} },
    "@/lib/recharge/server": { rechargeEnabled: () => channelEnabled, rechargeProducts: () => onsiteRecharge ? {[productId]:"chatgpt_card"} : {}, redeemedOrderIds:async(user,ids)=>{assert.equal(user,"buyer");assert.deepEqual(ids,["order"]);if(ledgerError)throw Error("unavailable");return new Set(redeemed?["order"]:[]);} },
  });
  return {
    calls,
    request: () => route.GET(new Request("http://localhost/api/orders/order"), { params: Promise.resolve({ id: "order" }) }),
  };
}

test("unpaid reserved orders never read or return a card secret", async () => {
  const scenario = orderScenario();
  const response = await scenario.request();
  assert.equal((await response.json()).secret, null);
  assert.ok(!scenario.calls.includes("read:cards"));
  assert.match(response.headers.get("cache-control"), /no-store/);
});

test("paid orders return only their own sold card", async () => {
  const response = await orderScenario({ status: "paid" }).request();
  assert.equal((await response.json()).secret, "TEST_SECRET");
  const wrongCard = await orderScenario({ status: "paid", cardOwner: "another-order" }).request();
  assert.equal(wrongCard.status,503);
  assert.ok(!(await wrongCard.text()).includes("TEST_SECRET"));
});

test("onsite paid orders return an immediate-recharge action, never card contents, including a paused channel",async()=>{
  for(const channelEnabled of [true,false]){
    const response=await orderScenario({status:"paid",onsiteRecharge:true,channelEnabled}).request();
    const payload=await response.json();
    assert.equal(payload.status,"paid");assert.equal(payload.deliveryMode,"recharge");assert.equal(payload.delivered,true);
    assert.equal(payload.rechargeAvailable,channelEnabled);assert.equal(payload.secret,null);assert.equal(payload.stockOut,false);
    assert.equal(payload.redeemed,false);
    assert.ok(!JSON.stringify(payload).includes("TEST_SECRET"));
  }
});

test("confirmed redemption survives channel/mapping changes, keeps payment paid and card hidden",async()=>{
  for(const onsiteRecharge of [true,false]){
    const payload=await (await orderScenario({status:"paid",redeemed:true,onsiteRecharge,channelEnabled:false}).request()).json();
    assert.equal(payload.redeemed,true);assert.equal(payload.status,"paid");assert.equal(payload.deliveryMode,"recharge");assert.equal(payload.secret,null);
  }
  const failed=await orderScenario({status:"paid",onsiteRecharge:true,ledgerError:true}).request();
  assert.equal(failed.status,503);assert.ok(!(await failed.text()).includes("TEST_SECRET"));
});

test("onsite payment confirmation and late payment never reveal the reserved card",async()=>{
  for(const status of ["pending","expired"]){
    const scenario=orderScenario({status,paid:true,onsiteRecharge:true});
    const payload=await (await scenario.request()).json();
    assert.equal(payload.status,"paid");assert.equal(payload.delivered,true);assert.equal(payload.secret,null);
  }
  const payload=await (await orderScenario({status:"paid",stockOut:true,onsiteRecharge:true}).request()).json();
  assert.equal(payload.delivered,false);assert.equal(payload.stockOut,true);assert.equal(payload.secret,null);
  for(const buyer of [null,"another-buyer"]){
    const scenario=orderScenario({status:"paid",onsiteRecharge:true,buyer});
    assert.equal((await scenario.request()).status,403);assert.deepEqual(scenario.calls,["read:orders"]);
  }
});

test("other users and logged-out visitors cannot query payment or read cards", async () => {
  for (const buyer of ["other-buyer", null]) {
    const scenario = orderScenario({ buyer });
    assert.equal((await scenario.request()).status, 403);
    assert.deepEqual(scenario.calls, ["read:orders"]);
  }
});

test("expired paid orders are reconciled and delivered", async () => {
  const scenario = orderScenario({ status: "expired", overdue: true, paid: true });
  const response = await scenario.request();
  const payload = await response.json();
  assert.equal(payload.status, "paid");
  assert.equal(payload.secret, "TEST_SECRET");
  assert.ok(scenario.calls.includes("deliver_order"));
});

test("overdue orders check payment before releasing stock", async () => {
  const paid = orderScenario({ overdue: true, paid: true });
  assert.equal((await (await paid.request()).json()).status, "paid");
  assert.ok(!paid.calls.includes("expire_stale_orders"));
  const unpaid = orderScenario({ overdue: true });
  assert.equal((await (await unpaid.request()).json()).status, "expired");
  assert.ok(unpaid.calls.indexOf("query-payment") < unpaid.calls.indexOf("expire_stale_orders"));
});

test("delivery failures return a retryable error without revealing a card", async () => {
  const scenario = orderScenario({ paid: true, deliveryError: true });
  assert.equal((await scenario.request()).status, 503);
  assert.ok(!scenario.calls.includes("read:cards"));
});

test("storefront reads cached stock without blocking on reservation cleanup", async () => {
  const calls = [];
  let cacheOptions;
  let rows = [{ id: "sold-out", stock: 0, contact_only: false }, { id: "in-stock", stock: 2, contact_only: false }];
  const data = loadModule("../src/lib/data.ts", {
    "next/cache": { unstable_cache: (fn, _keys, options) => { cacheOptions = options; return fn; } },
    "@/lib/public-products-cache": { PUBLIC_PRODUCTS_TAG: "public-products", PUBLIC_PRODUCTS_TTL_SECONDS: 10 },
    "@/lib/env": { hasSupabaseConfig: () => true },
    "@/lib/supabase/server": { createServiceClient: () => ({ rpc: async (name) => { calls.push(name); return { error: null }; } }) },
    "@/lib/supabase/public": { createPublicClient: () => ({ from: () => ({ select: async () => { calls.push("read-stock"); return rows === null ? { data: null, error: { message: "down" } } : { data: rows, error: null }; } }) }) },
  });
  assert.deepEqual((await data.getPublicProducts()).map((p) => p.id), ["in-stock", "sold-out"]);
  assert.deepEqual(calls, ["read-stock"]);
  assert.deepEqual(cacheOptions, { tags: ["public-products"], revalidate: 10 });
  // 查询失败时在缓存函数内抛错（不缓存空列表），页面仍降级为空列表。
  rows = null;
  const originalError = console.error;
  console.error = () => {};
  try { assert.deepEqual(await data.getPublicProducts(), []); } finally { console.error = originalError; }
});

test("atomic reservation never falls back after a limit or database error", async () => {
  for (const message of ["ORDER_LIMIT_PENDING", "ORDER_LIMIT_IP", "ORDER_LIMIT_HOURLY", "database unavailable"]) {
    const calls = [];
    const db = { rpc: async (name, params) => { calls.push({ name, params }); return { data: null, error: { code: "P0001", message } }; } };
    const result = await reserveOrder(db, { p_user_id: "buyer" }, "127.0.0.1");
    assert.equal(result.error.message, message);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].name, "create_order_reserved_limited");
    assert.equal(calls[0].params.p_ip, "127.0.0.1");
  }
});

test("reservation compatibility applies only when the migration is absent", async () => {
  const calls = [];
  const db = { rpc: async (name) => { calls.push(name); return name.endsWith("_limited") ? { error: { code: "PGRST202" } } : { data: "order", error: null }; } };
  assert.equal((await reserveOrder(db, {}, null)).data, "order");
  assert.deepEqual(calls, ["create_order_reserved_limited", "create_order_reserved"]);
});


test("SMS orders expose actions and receipt status but never CDKs",async()=>{
 for(const smsReceived of [false,true]){
  const r=await orderScenario({status:"paid",onsiteSms:true,smsReceived}).request();const p=await r.json();
  assert.equal(p.deliveryMode,"sms");assert.equal(p.secret,null);assert.equal(p.smsReceived,smsReceived);assert.equal(JSON.stringify(p).includes("TEST_SECRET"),false);
 }
 const r=await orderScenario({status:"paid",onsiteSms:true,buyer:"another"}).request();assert.equal(r.status,403);
});

test("service (客服代充) products such as Pro never select or return the card secret", async () => {
  for (const productId of [PRO_PRODUCT, "00000000-0000-4000-8000-000000000000"]) {
    const scenario = orderScenario({ productId, status: "paid" });
    const response = await scenario.request();
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.deliveryMode, "service");
    assert.equal(body.delivered, true);
    assert.equal(body.secret, null);
    assert.ok(!JSON.stringify(body).includes("TEST_SECRET"));
  }
});

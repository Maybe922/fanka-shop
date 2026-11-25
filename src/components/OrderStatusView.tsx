"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Alert, Button, Card, Spinner, buttonVariants } from "@heroui/react";
import { CustomerService } from "./CustomerService";
import { RedemptionDemo } from "./purchase-demo/RedemptionDemo";
import { CancelOrderButton } from "./CancelOrderButton";
import type { OrderStatusPayload } from "@/lib/types";

type Props = {
  orderId: string;
  usageNotes?: string | null;
};

export function OrderStatusView({ orderId, usageNotes }: Props) {
  const [data, setData] = useState<OrderStatusPayload | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let inFlight = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      if (!active || inFlight) return;
      inFlight = true;
      try {
        const res = await fetch(`/api/orders/${orderId}`, { cache: "no-store" });
        if (res.ok) {
          const payload = (await res.json()) as OrderStatusPayload;
          if (!active) return;
          setData(payload);
          setError("");
          // 终态（已付/已过期）停止轮询
          if (payload.status === "paid" || (payload.status === "expired" && !payload.cancelledAt)) return;
        } else {
          const payload = await res.json();
          if (!active) return;
          setError(payload.error ?? "订单暂时无法查询，请稍后重试");
          if ([401,403,404].includes(res.status)) return;
        }
      } catch {
        // transient network error — keep polling
        if (active) setError("订单暂时无法查询，正在重试，请勿重复付款。");
      } finally {
        inFlight = false;
      }
      if (active) timer = setTimeout(poll, 2500);
    }

    poll();
    const refresh = () => { if (document.visibilityState === "visible") { clearTimeout(timer); void poll(); } };
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("focus",refresh);
      document.removeEventListener("visibilitychange",refresh);
    };
  }, [orderId]);

  async function handleCopy(secret: string) {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  if (error) return <Card className="p-6"><p role="alert" className="text-sm text-danger">{error}</p><div className="mt-4"><CustomerService/></div></Card>;

  if (!data) {
    return (
      <Card className="p-6 text-sm text-muted">正在查询订单状态…</Card>
    );
  }

  if (data.status === "pending") {
    return (
      <Card className="p-6 text-sm text-muted">
        <span className="inline-flex items-center gap-2.5">
          <Spinner size="sm" color="current" />
          {data.deliveryMode === "sms" ? "等待支付确认，完成后即可在本站接码…" : data.deliveryMode === "recharge" ? "等待支付确认，完成后即可在本站充值…" : data.deliveryMode === "service" ? "等待支付确认，完成后请联系客服为你充值…" : "等待支付确认，完成后这里会自动显示卡密…"}
        </span>
        <CancelOrderButton orderId={orderId} />
      </Card>
    );
  }

  if (data.status === "expired") {
    return (
      <Alert status="danger">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>{data.cancelledAt ? "订单已取消" : "订单已过期"}</Alert.Title>
          <Alert.Description>
            {data.cancelledAt ? "预留库存已释放，请勿继续付款。如已付款，系统仍会核验到账；长时间未更新请保留订单号联系客服。" : "本单超过支付时限未完成支付，库存已释放。请重新下单。"}
          </Alert.Description>
        </Alert.Content>
      </Alert>
    );
  }

  if (data.stockOut || !data.delivered) {
    return (
      <Alert status="warning">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>支付成功，但暂时缺货</Alert.Title>
          <Alert.Description>
            很抱歉，该商品库存不足，请保存本页链接并联系客服为你处理。
          </Alert.Description>
        </Alert.Content>
      </Alert>
    );
  }

  if (data.deliveryMode === "sms") {
    return <Card className="border-success/30 bg-success/5 p-6">
      <p className="text-sm font-semibold text-success">{data.smsReceived ? "已收码" : "支付成功"}</p>
      <p className="mt-3 text-sm leading-7 text-muted">卡密已与订单关联。进入接码页获取号码，在目标平台发送短信后，返回本站查看验证码。</p>
      <Link href={`/sms?order=${orderId}`} className={`${buttonVariants({variant:"primary"})} mt-5 w-fit`}>{data.smsReceived ? "查看验证码" : "立即接码"}</Link>
      <p className="mt-4 text-xs text-muted">也可从顶部「接码」入口找回订单与进度。仅支持短信，不支持 WhatsApp。</p>
    </Card>;
  }
  if (data.deliveryMode === "recharge") {
    return <Card className="border-success/30 bg-success/5 p-6">
      <p className="text-sm font-semibold text-success">{data.redeemed ? "已兑换" : "支付成功"}</p>
      <p className="mt-3 text-sm leading-7 text-muted">{data.redeemed ? "本订单已充值成功，可查看充值账号和处理结果。" : "订单已准备好，点击下方按钮，确认要充值的 ChatGPT 账号后即可提交。"}</p>
      <Link href={`/recharge?order=${orderId}`} className={`${buttonVariants({variant:data.redeemed?"secondary":"primary"})} mt-5 w-fit`}>{data.redeemed ? "查看充值结果" : "立即充值"}</Link>
      {!data.rechargeAvailable && !data.redeemed && <p className="mt-3 text-xs leading-6 text-muted">充值通道暂不可用或订单尚未关联购买账号，请稍后再试或联系客服。</p>}
      <div className="mt-4 flex items-center gap-3 text-xs text-muted"><span>{data.redeemed ? "此订单已完成兑换，不能重复充值。" : "已经充值的订单可进入查看结果，请勿重复兑换。"}</span><CustomerService/></div>
    </Card>;
  }

  if (data.deliveryMode === "service") {
    return <Card className="border-success/30 bg-success/5 p-6">
      <p className="text-sm font-semibold text-success">支付成功</p>
      <p className="mt-3 text-sm leading-7 text-muted">这个商品由客服为你充值开通，无需查看或复制卡密。请联系客服，提供订单号和要充值的 ChatGPT 账号邮箱。</p>
      <div className="mt-5"><CustomerService/></div>
      <p className="mt-4 text-xs leading-6 text-muted">卡密已与订单绑定，仅供客服为你充值使用，不在网页展示。</p>
    </Card>;
  }

  return (
    <>
      <Card className="border-success/30 bg-success/5 p-6">
        <p className="text-sm font-semibold text-success">
          支付成功，卡密已发放
        </p>
        <div className="mt-4 flex items-center gap-3">
          <code className="flex-1 break-all rounded-lg border border-border bg-surface px-4 py-3 font-mono text-sm">
            {data.secret}
          </code>
          <Button
            variant="primary"
            className="shrink-0"
            onPress={() => handleCopy(data.secret as string)}
          >
            {copied ? "已复制" : "复制"}
          </Button>
        </div>
        <p className="mt-3 text-xs text-muted">
          请妥善保存卡密。建议截图本页，卡密仅发放一次。
        </p>
      </Card>

      <UsageGuide notes={usageNotes} />
    </>
  );
}

function UsageGuide({ notes }: { notes?: string | null }) {
  if (!notes || !notes.trim()) return null;
  return (
    <Card className="mt-5 overflow-hidden p-0">
      <div className="flex items-center gap-2 border-b border-separator bg-surface-secondary px-6 py-3.5">
        <BookIcon />
        <h2 className="text-sm font-semibold tracking-tight">使用教程</h2>
        <span className="ml-auto font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
          how to use
        </span>
      </div>
      <div className="whitespace-pre-line px-6 py-5 text-sm leading-relaxed text-foreground/80">
        {notes}
      </div>
      {notes.toLowerCase().includes("hongyunai.pro") && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-6 py-3"><span className="text-xs text-muted">HongyunAI 信用卡充值操作示意，其他通道请按上方说明操作。</span><RedemptionDemo /></div>}
    </Card>
  );
}

function BookIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className="h-4 w-4 text-accent"
      aria-hidden
    >
      <path
        d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15H5.5A1.5 1.5 0 0 0 4 20.5V5.5ZM20 5.5A1.5 1.5 0 0 0 18.5 4H13v15h5.5a1.5 1.5 0 0 1 1.5 1.5V5.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

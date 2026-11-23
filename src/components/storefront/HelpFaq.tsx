import { Accordion } from "@heroui/react";
import { ChevronDown } from "lucide-react";

const questions = [
  { question: "会员明天到期，今天能提前充值吗？", answer: "本站自助充值暂不覆盖或叠加已有会员，不能保证提前充值后顺延。请等目标 ChatGPT 账号实际恢复为免费版，再复制最新 Session 提交。其他套餐或升级需求请按商品说明联系客服确认。" },
  { question: "我已经付款了，但会员还没到期，怎么办？", answer: "先等待账号恢复免费版，无需重复购买。届时用下单邮箱登录「我的订单」，打开原来的已付款、未兑换订单，点击「立即充值」，重新复制最新 Session 并核对目标邮箱。若订单有有效期限制，请以商品说明为准；接近限制时联系客服。" },
  { question: "已经到了预计到期那天，为什么还提示已有会员？", answer: "日期不代表当天零点就恢复免费版，请以 ChatGPT 实际显示的套餐状态为准。仍有会员时先不要反复提交。恢复免费版后重新复制最新 Session；仍被拦截时，携订单号和错误提示截图联系客服。" },
  { question: "账号检测通过，就一定能充值成功吗？", answer: "不是。基础检测只根据你粘贴的 Session 判断套餐和账号类型，不查询准确到期日，也不能保证登录凭证有效或通道一定受理。最终以充值通道的校验结果为准；「暂时无法判断」也不等于账号一定不能充值。" },
  { question: "等到会员到期，购买的订单已经超过 7 天了怎么办？", answer: "充值页默认只展示最近 7 天的订单。点击「超过一周？前往兑换」进入历史订单充值页，或从「我的订单」打开原订单。7 天只是列表筛选范围，不是订单或卡密有效期；具体有效期请查看商品说明。" },
  { question: "付款后没有看到卡密，正常吗？", answer: "支持本站充值的商品会自动关联订单和卡密，不向买家展示卡密。付款完成后，在订单页点击「立即充值」即可；充值成功后显示「已兑换」，按钮改为「查看充值结果」。其他商品按订单交付说明使用。" },
  { question: "怎么找回之前购买的订单？", answer: "使用下单时的同一邮箱登录「我的订单」。支持本站充值的未兑换订单可继续充值，已兑换订单可查看充值结果；其他商品可在订单详情查看交付内容和使用说明。" },
  { question: "收不到登录验证码怎么办？", answer: "先确认邮箱填写正确，再检查垃圾邮件。稍后重试仍未收到时，可通过右上角「客服」联系我们。" },
  { question: "商品显示缺货，还能购买吗？", answer: "缺货商品暂时无法自助下单。可以稍后查看库存，或联系客服咨询补货情况。" },
];

export function HelpFaq() {
  return (
    <Accordion className="rounded-2xl border border-border bg-surface px-5" aria-label="常见问题">
      {questions.map(({ question, answer }) => (
        <Accordion.Item key={question} id={question}>
          <Accordion.Heading>
            <Accordion.Trigger className="min-h-14 gap-4 py-4 text-left text-sm font-medium">
              {question}
              <Accordion.Indicator><ChevronDown size={16} aria-hidden="true" /></Accordion.Indicator>
            </Accordion.Trigger>
          </Accordion.Heading>
          <Accordion.Panel>
            <Accordion.Body className="pb-5 text-sm leading-7 text-muted">{answer}</Accordion.Body>
          </Accordion.Panel>
        </Accordion.Item>
      ))}
    </Accordion>
  );
}

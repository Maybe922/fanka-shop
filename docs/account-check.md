# 账号检测

独立路由 `/account-check`，入口位于 Logo 右侧，无需商城登录或订单。分两层：

1. **基础检测（浏览器内）**：解析用户粘贴的 Session，得到邮箱、套餐、账号类型、用户名（`user.name`）和账号创建时间（`account.createdTime`）。判断逻辑见 `src/lib/account-check.ts`，与提交充值共用会员与工作区判断。
2. **在线详情（只读）**：浏览器只把 `accessToken` 和 `Session.account.id` 发到 `POST /api/account-check`，服务器转发到固定地址 `https://chatgpt.com/backend-api/accounts/check/v4-2023-04-27`，只返回白名单字段（`src/lib/subscription-details.ts`）：套餐、订阅是否有效、到期 / 续期时间、付款周期、结算币种、是否自动续费、订阅来源平台、账号创建时间。

## 数据处理

- 不发送完整 Session、sessionToken、卡密或订单数据。Token 只在本次请求的内存里使用：不写日志、不进数据库、不回显。
- 只认与 `Session.account.id` 完全一致的账号条目，不回退到其他团队或工作区。
- 限流：每个 IP（Caddy 写入的 `x-fanka-client-ip`）10 分钟 6 次，全站 10 分钟 150 次（单进程内存计数）。校验 Origin，限制请求体 16 KB，上游 12 秒超时，不跟随重定向。
- 上游 401 提示重新复制 Session；403 / 429 / 网络异常如实显示「订阅详情暂时查不到」，并退回基础检测结果，绝不把失败显示成免费或无订阅。

## 展示约定

- `Session.expires` 是登录有效期，绝不展示为会员到期日；会员到期只来自 `entitlement.expires_at`，日期按北京时间显示。
- 结算币种按币种名称展示（如「菲律宾比索 · PHP」），不推断账单地址所在国家。
- `will_renew` 缺失显示「未能确认」，不等于已关闭。
- 订阅来源只映射已知值（网页订阅 / 苹果 App Store / Google Play），其余显示「其他渠道」。
- 结论：免费个人账号「可以开通」；有效会员且已关闭自动续费显示「N 天后可开通」；仍开着自动续费提示先取消；团队账号提示切换个人账号。实际能否开通以充值通道校验为准。

## 历史

2026-10-28 从腾讯云出口调用该接口返回 403（见主仓库 `docs/subscription-query-research.md`），因此当时只做了浏览器内基础检测。2026-11-25 迁到日本服务器后，经用户授权用其本人账号实测一次：返回 200 JSON，字段与上述一致；无凭证探测（curl 与 Node fetch）均为正常 401 JSON，没有 Cloudflare 挑战。

验证：`node --experimental-strip-types --test tests/account-check.test.mjs tests/subscription-details.test.mjs`，全部为虚构数据。

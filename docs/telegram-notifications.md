# Telegram 订单和充值提醒

独立服务器任务每分钟运行一次，只读取已付款订单和已确认成功的本站充值。通知不在支付回调或充值请求内执行，Telegram 不可用时不影响付款、发卡或充值。

通知包括商品、订单号、北京时间和后台入口；付款通知还包括实付金额。不读取或发送客户邮箱、Session、accessToken、卡密或商户密钥。未付款订单和未确认的充值结果不通知。本次只接入付款成功、充值成功两类通知。

## 配置与运行

Node.js 22.13+，使用内置 SQLite，无新增依赖或业务数据库迁移。服务器 `.env.local` 提供 Supabase 配置；单独的 `.env.telegram-notifications`（权限 600，已被 `.env*` 忽略）提供：

```dotenv
SHOP_TELEGRAM_BOT_TOKEN=
SHOP_TELEGRAM_CHAT_ID=
# 首次启用时刻的 ISO 时间；禁止在原账本上改动此值或接收人
SHOP_TELEGRAM_ENABLED_AT=
```

默认账本为仓库相邻目录 `backups/fanka/telegram-notifications/notices.sqlite`，目录权限 700、文件 600。可通过 `SHOP_TELEGRAM_STATE_DIR` 指定其他持久目录；不要放到发布目录或临时目录。账本和 `.env.telegram-notifications` 需要随服务器一起安全备份。若迁移服务器，保留两者，禁止重建空账本后追溯发送旧通知。

每分钟使用 `flock` 运行 `node scripts/telegram-notifications.mjs`，外部锁避免多进程重入。支付和充值各自通过“时间、UUID”游标分页，游标与待发送消息在同一 SQLite 事务中持久化。时间从接入时刻起算，接入前付款的订单若接入后才成功充值，仍会发送充值成功通知。

以“付款/充值 + 订单 ID”为唯一事件键。重复查单、回调、扫描和正常进程重启不会重复发送已确认送达的事件。失败退避重试，遵守 Telegram 429 Retry-After。400/401/403 明确拒绝的消息标记 blocked 并记录数量，修复配置后需人工恢复。

Telegram sendMessage 不提供客户端幂等键：网络断开时无法确认是否送达，或送达后、本地记账前进程退出，重试可能造成少量重复。优先保留并补发，不能承诺所有故障下严格只发送一次。

## 运维

日志只记录数量和错误类别，不打印 Token、Telegram 请求 URL 或原始响应。`notices` 表记录发送状态、尝试次数和 Telegram 消息 ID。排查时只读查看即可；不得为测试修改实际订单/充值状态。`blocked` 事件排查后改回 pending、next_attempt_at=0 可补发。

停用：移除标有 `fanka-telegram-notifications` 的 crontab 行；保留账本，避免以后恢复时重复通知。不需要重启网站。

测试：`node --test tests/telegram-notifications.test.mjs`。使用虚构订单、内存或临时 SQLite 和替代发送函数，不调用真实支付或充值 API。

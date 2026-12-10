# 飞书通知

店铺发给店主的所有消息都走同一个飞书群「自定义机器人」，不再使用 Telegram。发送、签名和响应判断共用 `src/lib/feishu-webhook.mjs`。

| 消息 | 谁发 | 配置 |
| --- | --- | --- |
| 付款成功、本站充值成功 | 服务器 cron `scripts/feishu-notifications.mjs`（下文详述） | `.env.feishu-notifications` |
| 已付但缺货（红色）、商品售罄（橙色） | 网站进程 `src/lib/alert.ts`，发卡/查单时实时发 | `.env.local` 的 `FEISHU_WEBHOOK_URL`、`FEISHU_WEBHOOK_SECRET` |
| 每日备份失败（红色） | `scripts/backup-supabase.mjs` | 同上，读 `.env.local` |

两份配置填同一个机器人即可。`.env.local` 改动后需重启网站进程才生效；cron 脚本每次运行都重新读取。缺货/售罄告警仍由数据库字段原子去重（同一订单/商品只发一次），飞书发送失败只记日志、不重试，不影响发卡。

## 付款和充值通知

独立服务器任务每分钟运行一次，只读取已付款订单和已确认成功的本站充值，推送到飞书群的「自定义机器人」。通知不在支付回调或充值请求内执行，飞书不可用时不影响付款、发卡或充值。

通知是一张卡片：标题（付款成功为绿色、充值成功为蓝色），正文含商品、订单号、北京时间，付款通知还包括实付金额，底部按钮跳后台订单页。不读取或发送客户邮箱、Session、accessToken、卡密或商户密钥。未付款订单和未确认的充值结果不通知。2026-12-10 之前这些消息发 Telegram（`scripts/telegram-notifications.mjs` 等，已删除）。服务器上旧账本 `backups/fanka/telegram-notifications/` 和 `.env.telegram-notifications` 保留不动，仅作记录。

## 飞书侧准备

1. 在飞书建一个群（只想自己看就建只有自己的群），群设置 → 群机器人 → 添加机器人 → **自定义机器人**。
2. 安全设置勾选 **签名校验**，记下密钥。不要开「自定义关键词」；「IP 白名单」可填服务器出口 IP。
3. 复制 webhook 地址（`https://open.feishu.cn/open-apis/bot/v2/hook/...`）。地址本身就是发送凭证，不要外传。

### 配置与运行

Node.js 22.13+，使用内置 SQLite，无新增依赖或业务数据库迁移。服务器 `.env.local` 提供 Supabase 配置；单独的 `.env.feishu-notifications`（权限 600，已被 `.env*` 忽略）提供：

```dotenv
SHOP_FEISHU_WEBHOOK_URL=
# 群机器人开了「签名校验」时填写；留空则不签名
SHOP_FEISHU_WEBHOOK_SECRET=
# 首次启用时刻的 ISO 时间；禁止在原账本上改动此值或 webhook 地址
SHOP_FEISHU_ENABLED_AT=
```

先发一条测试卡片确认接通（用 `.env.feishu-notifications` 的配置，不读数据库、不写账本）：

```bash
node scripts/feishu-notifications.mjs --test
```

默认账本为仓库相邻目录 `backups/fanka/feishu-notifications/notices.sqlite`，目录权限 700、文件 600。可通过 `SHOP_FEISHU_STATE_DIR` 指定其他持久目录，`SHOP_FEISHU_CONFIG` 指定其他配置文件；不要放到发布目录或临时目录。账本只存 webhook 地址的指纹，不存地址本身。账本和 `.env.feishu-notifications` 需要随服务器一起安全备份。若迁移服务器，保留两者，禁止重建空账本后追溯发送旧通知。

每分钟使用 `flock` 运行 `node scripts/feishu-notifications.mjs`（crontab 行尾标 `# fanka-feishu-notifications`），外部锁避免多进程重入。支付和充值各自通过“时间、UUID”游标分页，游标与待发送消息在同一 SQLite 事务中持久化。时间从接入时刻起算，接入前付款的订单若接入后才成功充值，仍会发送充值成功通知。

以“付款/充值 + 订单 ID”为唯一事件键。重复查单、回调、扫描和正常进程重启不会重复发送已确认送达的事件。失败退避重试；飞书自定义机器人限 5 条/秒、100 条/分钟，积压时每条间隔 300ms，被限流（11232）时整批暂停 60 秒以上。签名/时间戳错误（19021）、IP 白名单（19022）、关键词（19024）、地址失效等明确拒绝的消息标记 blocked 并记录数量，修复配置后需人工恢复。飞书大多数错误也回 HTTP 200，以响应体 `code` 为准。

飞书自定义机器人不提供幂等键：网络断开时无法确认是否送达，或送达后、本地记账前进程退出，重试可能造成少量重复。优先保留并补发，不能承诺所有故障下严格只发送一次。

### 运维

日志只记录数量和错误类别，不打印 webhook 地址、密钥或原始响应。`notices` 表记录发送状态、尝试次数和错误码。排查时只读查看即可；不得为测试修改实际订单/充值状态。`blocked` 事件排查后改回 pending、next_attempt_at=0 可补发。

换群/换机器人：账本绑定了原 webhook 的指纹，直接改地址会报 `configuration changed` 并停发。需要换时，把旧账本目录改名留存，新账本的 `SHOP_FEISHU_ENABLED_AT` 设为切换时刻。

停用：移除标有 `fanka-feishu-notifications` 的 crontab 行；保留账本，避免以后恢复时重复通知。不需要重启网站。

测试：`node --test tests/feishu-notifications.test.mjs`（含共用发送模块）。使用虚构订单、内存或临时 SQLite 和替代发送函数，不调用真实支付、充值或飞书 API。

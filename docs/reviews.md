# 用户评价墙 / 黑五 2026

公开页 `/reviews`，后台 `/admin/reviews`。注册登录用户可提交一条文字评价，无购买要求，不假称已购买。昵称自填且不读取邮箱；公开查询只取 id、昵称、正文、提交时间及本期资格。

每账号唯一约束防止并发重复参抽。通过 Next.js Server Action 提交，getUser 验证身份，身份和时间不取表单。用户需同意公开内容。RLS 开启，anon/authenticated 无直接表访问权限。真实评论以 React 文本转义显示，不执行 HTML。

本期 `black-friday-2026` 截止北京时间 2026-11-27 23:59:59（整秒包含在内，比较 `< 2026-11-28T00:00:00+08:00`）。created_at 由数据库写入，eligible 为生成列。截止后仍可评价但无本期资格。两位不同账号各获 ChatGPT Plus 一个月。未实现自动抽奖、中奖通知或兑换接口。开奖时间和交付方式随公告明确。

后台可分页查看所有评论及资格，隐藏需写明原因并记录管理员和时间；恢复展示不影响资格。不得因为负面观点隐藏。当前仅保存最近一次处理信息。

## 开奖时

等用户明确要求开奖后，再读取 `campaign='black-friday-2026' AND eligible=true` 的全部记录，按 created_at、id 稳定排序、分页直到结束。不要用公开墙的可见记录代替完整参抽名单，也不要漏掉被隐藏的记录。每账号已数据库去重。先将名单、规则、截止时间及文件摘要存档，再随机抽取两位不同用户并保存结果；不足两位时先向活动所有者确认处理方式。对外不得公布 UUID、邮箱等账号信息。届时可用 user_id 在受授权后台联系中奖者。

## 部署 / 备份

先执行 `supabase/migrations/20261029_reviews.sql`，再发布应用。现有每日备份已包含 shop_reviews。恢复时省略生成列 eligible，让数据库从原 created_at 重新计算；不要改变原时间、user_id 或 campaign。回滚前端不删表、不覆盖新评论。

验证：`PGLITE_MODULE=/path/to/@electric-sql/pglite/dist/index.js node --test --experimental-strip-types tests/reviews*.test.mjs`，另运行 lint 和 build。

# 本站接码

商品 76d9a615-54f0-4e41-b036-a178263e229a，¥9.90，每份库存卡密与已付款订单一一关联。卡密只在服务端传给 https://sms.qifeng-ai.com/api/v1，不向买家浏览器返回。API 产品能力是美国 +1 SMS，不支持 WhatsApp。

执行 supabase/migrations/20261029_sms_sessions.sql 后发布应用。新增 sms_sessions 仅 service_role 可读写；订单归属、已付款状态和卡密双向绑定在服务端及 claim RPC 内校验。card_hash 唯一阻止重复库存卡被多个订单同时使用。更换已绑定卡密后不会自动继承旧进度，需人工核对。

GET /api/sms/orders 支持最近七天、历史分页与指定本人订单。GET /api/sms/orders/:id 恢复进度；POST 接受 allocate/change/stop。前端不能传入卡密或供应商号码 ID。每次请求通过数据库租约串行化，GET 最少间隔五秒。购买页面、订单列表、交付页面均提供接码入口。收到短信显示已收码，不保证目标平台验证成功。

取号和换号先落库 request ID、操作类型及目标路径，再向供应商 POST。超时或进程中断后，先查询原 operation；404 时仅以原请求 ID 重放原操作。供应商 pending/review 阻止新操作。停止请求超时后只查询，不自动重发；若长时间仍 waiting，请人工核对通道状态。未知状态保留原进度、禁止写操作。Retry-After 和 prepareAt 控制恢复时间。验证码原样保留字符串，避免丢失前导零；供应商响应通过字段白名单，禁止原样返回或日志打印。

目前页面持续打开时每五秒查询活动号码；关闭页面不停止供应商订单，回来查询恢复。closed 状态停止页面轮询。近期订单显示由上一次查询结果更新。后台不另建取号定时任务，不会自动消耗下一次额度。

备份脚本包括 sms_sessions。回滚应用时保留该表及操作记录，禁止删除/重置请求 ID 后重新取号。

验证：PGLITE_MODULE=/path/to/@electric-sql/pglite/dist/index.js node --test --experimental-strip-types tests/sms.test.mjs tests/orders.test.mjs。网络由测试替身完全隔离。生产只读 GET /cdk 核验不取号、不扣次；真实接收短信需使用专门测试订单，由使用者在目标平台主动发送。

# SEO 基础与后续运营

## 本次实现

- 首页与帮助页：独立标题、描述、canonical、Open Graph 和 Twitter 分享文字。
- `/products/[id]`：无需登录的商品详情，复用现有购买/售后说明与客服组件；原结算路径和登录要求保留。
- 详情页从公开商品视图读取实时价格与库存，仅对自助商品标注 Offer。未添加虚构评分、销量或官方授权声明。客服商品价格明确为参考价。
- 首页商品名称链接详情页；结构化数据提供商品与面包屑，首页提供网站名称。
- `/sitemap.xml`：仅首页、帮助页、当前公开商品；不伪造最后更新时间。上游读取失败返回错误，避免用空目录宣告商品全部消失。
- `/robots.txt`：提供 sitemap；私有页面通过 noindex 排除，允许爬虫读取这些标记。noindex 不是访问权限控制，原鉴权保留。
- Vercel 测试环境继续 noindex，站点地图为空，robots 禁止抓取。
- 新增 SEO 商品读取不执行库存回收、下单或支付操作。

## 站长平台（尚未提交）

1. 用站点所有者的 Google 账号进入 https://search.google.com/search-console ，添加 `https://cngptplus.shop/` 网址前缀资源，或通过 DNS 验证域名资源。
2. 完成所有权验证后提交 `https://cngptplus.shop/sitemap.xml`。
3. 用“网址检查”检查首页、帮助页、一个自助商品和一个客服商品，必要时申请索引。提交不代表保证收录或排名。
4. 可在 Bing Webmaster Tools 添加同一站点；是否添加百度站长平台取决于实际目标用户与验证条件。

## 内容与流量观察

每周记录 Search Console 的展示、点击、搜索词、被索引页面，以及网站购买转化。不要用一次 site: 搜索判断全部收录状态。

下一批内容应根据真实客服问题补充：Plus 卡充的购买和充值步骤、不同交付方式的适用条件、付款后如何找回订单、充值异常如何提供售后信息。优先在商品和帮助页增加具体答案；不要批量生成重复关键词页面。

当前商品介绍主要复用已有业务内容；套餐适用条件、交付时效等只能由商家确认后补充，不应编造。没有使用付费外链、关键词堆砌或虚构用户评价。

参考：
- https://developers.google.com/search/docs/specialty/ecommerce/help-google-understand-your-ecommerce-site-structure
- https://developers.google.com/search/docs/specialty/ecommerce/designing-a-url-structure-for-ecommerce-sites
- https://developers.google.com/search/docs/appearance/title-link

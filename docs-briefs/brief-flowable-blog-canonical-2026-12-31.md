# flowable.me 博客 canonical 尾斜杠修复简报（待 Alex 审）

日期：2026-12-31
触发：Ahrefs Site Audit 2026-12-31 13:10 CST 邮件（Health 98，Errors 5；Top issue「Canonical points to redirect: 2」），Muse 当日实查生产定位。

## 实查结论（生产，2026-12-31 13:15 CST 前后）

- `https://flowable.me/blog` → 308 → `/blog/`（200）；`/blog/` 的 canonical 却是 `https://flowable.me/blog`（无尾斜杠），即 canonical 指向一个重定向。
- 同型第二处：`/blog/page2` → 308 → `/blog/page2/`，canonical 为无尾斜杠的 `/blog/page2`。这两处正好对应 Ahrefs 的 2 条。
- sitemap 里收录的是 `https://flowable.me/blog`（无尾斜杠），对应 Ahrefs「3XX redirect in sitemap: 1」。
- 其余 sitemap 58 条 URL 实查：除 `/blog` 外全部 200 无跳转；全部 canonical 目标中只有 `/blog` 是重定向。站内导航博客链接已是 `/blog/`，不用动。
- 根源：博客列表/分页是目录式 index 页，托管层（Cloudflare Pages）强制尾斜杠；但构建脚本按 cleanUrl 无尾斜杠形态生成 canonical 与 sitemap。相关脚本：`website/scripts/inject-meta.js`（canonical/og:url 注入，含 `/blog` 的 ROUTE_META_OVERRIDES）、`website/scripts/fix-sitemap.js`（normalizeRoute 去尾斜杠）。

## 修复要求（本地 agent 开发，dev 分支）

1. 博客列表与分页路由（`/blog/`、`/blog/page<N>/`）的 canonical 与 og:url 改为带尾斜杠形态，与托管层实际 200 URL 一致；其余页面 canonical 形态不变（文档页无尾斜杠是 200，不要全站加斜杠）。
2. sitemap 中 `/blog` 改为 `https://flowable.me/blog/`；分页页仍不进 sitemap（现有 SKIP 规则保留）。
3. 构建后自检脚本或验收步骤：遍历构建产物全部 canonical，逐个请求（或对照产物路径）确认目标不重定向；把结果贴回验收。
4. 不改 `_redirects`、不改导航、不动文档页 URL 形态。

## 验收标准

- 生产 `/blog/` canonical = `https://flowable.me/blog/`；`/blog/page2/` canonical 带尾斜杠。
- sitemap 无 3XX 条目；抽查文档页 canonical 与修复前一致。
- Ahrefs 下次 crawl「Canonical points to redirect」与「3XX redirect in sitemap」归零（以其 crawl 结果为准，不以本地判断代替）。

## 明确不做 / 待定

- `/blog/tags` 与 `/404` 的 canonical 目前指向首页（实查发现）——是否处理另行决定，不在本简报范围。
- Ahrefs 其余项（meta description too short 49、missing alt 3、H1 missing 2、broken redirect 1、4XX 1）不在本简报；broken redirect / 4XX 的具体 URL 邮件未列，需进 Ahrefs 后台看，本简报不猜。

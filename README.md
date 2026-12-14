# 家庭点餐

家里人一起用的点餐小站：菜谱按人分、各加各的，谁都能点菜、做菜、打勾、看记录。
部署在 Cloudflare Worker（项目名 `eat`），三台手机打开同一个地址，看到的是同一份数据。

## 结构

- `client/` — 前端源码（React 19 + Vite + Tailwind v4 + Motion + GSAP + three）。
  `client/public/dishes/` 是 26 张内置菜品图，构建时原样复制到 `public/`。
- `public/` — `bun run build:app` 产出的成品（静态文件），Worker 的 assets 目录。
- `worker.js` — 部署入口：
  - `/actions` — 数据接口，读写 D1（绑定 `DB`），菜谱、点单、买菜勾选都在这里；
  - `/api/upload`、`/api/img/<key>` — 用户上传的菜品图，存 KV（绑定 `IMAGES`）；
  - `/api/ai-recipe` — 调 DeepSeek 生成/修改菜谱；
  - `/api/feedback` — 许愿，用 `GITHUB_TOKEN` 自动在 `bajibaji/eat` 开 PR。
- `migrations/0001_init.sql` — D1 建表脚本。
- `server/`、`drizzle/` — 旧空间版的存档源码，Cloudflare 部署用不到，保留备查。

## 本地开发

```bash
bun install
bun run build:app        # 重新生成 public/ 成品（改了 client/ 源码后要跑）
npx wrangler dev --port 8787   # 本地 Worker + 本地 D1/KV
```

前端热更新另开一个终端：

```bash
bun run dev              # http://localhost:5173，/actions 和 /api 代理到 8787
```

本地 D1 第一次要先建表：

```bash
npx wrangler d1 execute eat-db --local --file=migrations/0001_init.sql
```

本地密钥：Cloudflare 上的密钥（`GITHUB_TOKEN`、`DEEPSEEK_APIKEY` 等）**不会**自动带到本地，
`wrangler dev --local` 只读项目根目录的 `.dev.vars`（已 gitignore，模板见 `.dev.vars.example`）。
没配时，本地许愿/AI 会返回 503 并提示去哪儿配；线上站点不受影响。

## 部署

首次（已经做过一次，换账号时参考）：

```bash
npx wrangler d1 create eat-db
npx wrangler kv namespace create IMAGES
# 把返回的 database_id / namespace id 填进 wrangler.jsonc
npx wrangler d1 execute eat-db --remote --file=migrations/0001_init.sql
```

日常：

```bash
bun run build:app   # 改了 client/ 前端源码才需要
bun run build       # 只校验 public/ 成品在不在（Cloudflare 构建跑的就是这个）
npx wrangler deploy
```

推到 `main` 后 Cloudflare 也会自动部署：构建命令是 `npm run build`，只校验 `public/` 成品在不在，
**不从源码重新构建**（Cloudflare 构建环境里 vite/依赖不一定装得上）。所以改完前端要先本地
`bun run build:app` 把成品提交进 `public/` 再推。自定义域 `eat.bajibaji.party` 在 Cloudflare 控制台托管，不写进 `wrangler.jsonc`。

## 密钥（Cloudflare → Worker `eat` → 设置 → 变量和机密）

| 名称 | 用途 | 没配时 |
| --- | --- | --- |
| `FAMILY_PIN` | 家庭口令：第一次打开输入，之后这台设备 30 天免输 | 不锁站（任何人都能进） |
| `GITHUB_TOKEN` | 许愿自动建分支、开 PR | `/api/feedback` 返回 503，应用里如实提示 |
| `DEEPSEEK_APIKEY`（或 `DEEPSEEK_API_KEY`） | AI 写菜谱 | `/api/ai-recipe` 返回 503，AI 面板提示还没配好 |

可选：`AUTH_SECRET` 用于给登录 cookie 签名（不配就用 `FAMILY_PIN` 派生）；
`AI_BASE_URL` 默认 `https://www.cctq.ai/v1`（OpenAI 兼容的 DeepSeek 代理，`cn.cctq.ai` 同样可用），
`AI_MODEL` 默认 `deepseek-v4.1-flash`（中转站上的 flash 模型，即官方的 `deepseek-flash`；只用 flash）。

## 访问控制

这站是家里内部用的。配了 `FAMILY_PIN` 之后：

- 没登录打开首页，只看到登录页；`/index.html` 也一样；
- `/actions`、`/api/upload`、`/api/img/*`、`/api/ai-recipe`、`/api/feedback` 全部返回 401，
  外人改不了数据、用不了 AI 额度、也开不了许愿 PR；
- 登录成功后发一个 30 天有效的 HttpOnly cookie（HMAC 签名），换口令后旧 cookie 全部失效；
- JS/CSS/菜品图这些静态文件仍可公开读取，但里面没有家里的数据。

`GITHUB_TOKEN` 是 fine-grained token：Resource owner `bajibaji`，只选 `eat` 仓库，
权限给 Contents（Read and write）和 Pull requests（Read and write）。

## 许愿

应用里点「许愿」，填愿望和细说，点「提交愿望」→ 页面 POST 到本站 `/api/feedback` →
Worker 用 `GITHUB_TOKEN` 在本仓库建一个 `feedback/…` 分支、写一个 Markdown 文件、
开一条标题为「愿望：…」的 PR。提交的人不用跳 GitHub、不用登录，提交完当场拿到 PR 链接。

## AI 菜谱

菜谱页「AI 写菜谱」打开聊天面板：说想吃什么（人数、口味、时间、忌口都行），也可以点「＋图」
发一张冰箱、食材或成品菜的照片。Worker 转发到 DeepSeek 官方的 Chat Completions 格式：

- 模型只用 flash（`deepseek-v4.1-flash`），显式开思考模式：`thinking: {type: "enabled"}` +
  `reasoning_effort: "high"`（思考模式下 `temperature` 不生效，不传）；
- `response_format: {type: "json_object"}`，system 提示里给出 JSON 结构和样例，输出 `{reply, dish}`；
- `stream: true` + `stream_options: {include_usage: true}`：上游 SSE 原样透传给前端，
  前端累积 `delta.reasoning_content`（实时显示思考过程）和 `delta.content`（最终 JSON）；
- 多轮对话：assistant 原样回传上一轮的 JSON 内容；未带 tools 时 `reasoning_content` 不回传（官方约定）；
  历史里最多保留最近 2 张图，更早的图用文字占位；
- 图像理解：user 消息用 content 数组 `[text, image_url(data URL, detail: "low")]`，前端把图压到 768px webp；
- 上下文缓存：system 提示固定、消息前缀保持一致，自动命中（第二轮起 prompt 缓存命中）；
- 官方 `latest_reminder` 元信息标记当前中转站会当乱码处理，默认不发，直连官方时可设 `AI_REMINDER=1` 打开；
- 中转站不认某个扩展字段（400/422）时 Worker 自动降级重试（去 reminder → 关思考），鉴权/限流/服务端错误直接报。

## 自定义图片

加菜/改菜谱时可以上传自己拍的成品图：前端把图压到最长边 1280、转 webp，
POST 到 `/api/upload` 存 KV，菜谱记录里只存 `/api/img/<key>`；
界面优先显示自定义图，没有就回落到内置图，再没有就是分类色块大字。

## 数据

菜谱和点单都在 D1。旧的 Muse 空间数据不会自动迁移过来；要保留可以在空间里导出后
按 `migrations/0001_init.sql` 的表结构导入，或在新站里重新添加。

# 家庭点餐

家里人一起用的点餐小站：自己注册账号、组建家庭群组；菜谱按人分在各自名下，谁都能点菜、做菜、打勾、看记录。
部署在 Cloudflare Worker（项目名 `eat`），一家人打开同一个地址，看到的是同一份数据。

## 结构

- `client/` — 前端源码（React 19 + Vite + Tailwind v4 + Motion + GSAP + three）。
  `client/public/dishes/` 是 26 张内置菜品图，构建时原样复制到 `public/`。
- `public/` — `npm run build:app` 产出的成品（静态文件），Worker 的 assets 目录。
- `worker.js` — 部署入口：
  - `/api/register`、`/api/login`、`/api/logout`、`/api/me` — 账号注册登录与会话（HttpOnly cookie，30 天）；
  - `/actions` — 数据接口，读写 D1（绑定 `DB`），菜谱、点单、买菜勾选、家庭成员都在这里，按家庭隔离；
  - `/api/upload`、`/api/img/<key>` — 用户上传的菜品图，存 KV（绑定 `IMAGES`），按家庭校验；
  - `/api/ai-recipe` — 调 DeepSeek 生成/修改菜谱（只有站长用部署的密钥，其他人用自己的 Key）；
  - `/api/feedback` — 许愿，用 `GITHUB_TOKEN` 自动在 `bajibaji/eat` 开 PR。
- `migrations/0001_init.sql` — D1 建表脚本（菜谱、点单）。
- `migrations/0002_accounts.sql` — 账号体系：用户、家庭、会话，菜谱/点单加家庭和成员归属列。
- `migrations/0003_wishes_and_item_cooks.sql` — 想吃清单表，点单项加菜谱主人、接单人、做不了回应列。
- `server/`、`drizzle/` — 旧空间版的存档源码，Cloudflare 部署用不到，保留备查。

## 账号与家庭

- **注册**：用户名 + 密码（PBKDF2-SHA256 加盐哈希存 D1，不存明文）+ 家里人怎么称呼你。
- **站长**：站点第一个注册的账号自动成为站长（`users.is_site_owner = 1`），自动建好家庭并接管
  账号体系之前的老数据（`family_id = 0` 的菜谱和点单）。**部署者请第一个注册。**
- **家庭码**：每个家庭有一个 6 位家庭码（在「我的」里看，可复制、家庭主可换新码）。之后注册的家人
  填家庭码加入；也可以选择"创建新家庭"（建的人就是那个家庭的家庭主）。不同家庭的数据完全隔开。
- **成员**：每个人登录即身份，不再有"我是谁"切换。菜谱归属绑定到成员账号（`dishes.owner_id`），
  点菜页按人分组显示、菜谱页可按人筛选；改名字时名下的菜谱和点单署名一起跟着改。
- **权限**：家庭成员共享本家庭的菜谱和点单；家庭主可以移出成员、换家庭码、改家庭名；被移出的人
  下次请求即失效，登录后回到"加入/创建家庭"页。
- 登录会话记在 D1 的 `sessions` 表（cookie 里是随机 token，库里只存它的 SHA-256），30 天有效，
  退出登录即删。

## 本地开发

```bash
npm install
npm run build:app        # 产出 public/
npx wrangler dev --port 8787 --local   # 本地 Worker + 本地 D1/KV
```

前端热更新另开一个终端：

```bash
npm run dev              # http://localhost:5173，/actions 和 /api 代理到 8787
```

本地 D1 第一次要先跑迁移：

```bash
npx wrangler d1 migrations apply eat-db --local
```

本地密钥：Cloudflare 上的密钥（`GITHUB_TOKEN`、`DEEPSEEK_APIKEY` 等）**不会**自动带到本地，
`wrangler dev --local` 只读项目根目录的 `.dev.vars`（已 gitignore，模板见 `.dev.vars.example`）。
没配时，本地许愿/AI 会返回 503 并提示去哪儿配；线上站点不受影响。

## 静态门检查

源码不允许出现任何注释（JS/TS/TSX、CSS、HTML 内联脚本、SQL、JSONC 都算）。提交前运行：

```bash
npm run check
```

检查项：源码零注释扫描、`worker.js` 语法检查、`tsc --noEmit` 类型检查、`package.json` 与
`wrangler.jsonc` 配置校验、`public/index.html` 引用的构建资源齐全、迁移文件命名规范、
更新公告文案口吻检查（`client/src/updates.ts` 每条 changed 不能出现开发行话、营销腔词，
公告是写给家里人看的，要俏皮、说人话）、`bun.lock` 与 `.dev.vars` 未被 git 跟踪。
GitHub Actions 也会在每次 push / PR 时自动跑
（`.github/workflows/check.yml`）。需要批量去注释时可用 `node tools/strip-comments.mjs <文件…>`。

## 部署

首次（已经做过一次，换账号时参考）：

```bash
npx wrangler d1 create eat-db
npx wrangler kv namespace create IMAGES
# 把返回的 database_id / namespace id 填进 wrangler.jsonc
```

日常（**账号体系上线这次要先跑迁移再部署**）：

```bash
npx wrangler d1 migrations apply eat-db --remote
npm run build:app
npx wrangler deploy
```

推到 `main` 后 Cloudflare 也会自动部署；Cloudflare 构建命令是 `npm run build`（只校验 `public/` 成品在不在）。

## 密钥（Cloudflare → Worker `eat` → 设置 → 变量和机密）

| 名称 | 用途 | 没配时 |
| --- | --- | --- |
| `DEEPSEEK_API_KEY`（或 `DEEPSEEK_APIKEY`） | 站长的 AI 写菜谱额度（**只有站长账号能用，token 费由站长承担**） | 站长用 AI 时返回 503 并提示配密钥 |
| `GITHUB_TOKEN` | 许愿自动建分支、开 PR | `/api/feedback` 返回 503，应用里如实提示 |
| `AUTH_SECRET` | 加密成员自填的 AI Key（派生 AES-GCM 密钥） | 回退到旧的 `FAMILY_PIN` 或固定串；建议配一个 |

可选：`AI_BASE_URL` 默认 `https://www.cctq.ai/v1`（OpenAI 兼容的 DeepSeek 代理，`cn.cctq.ai` 同样可用），
`AI_MODEL` 默认 `deepseek-v4.1-flash`（中转站上的 flash 模型，即官方的 `deepseek-flash`；只用 flash）。

旧的 `FAMILY_PIN` 家庭口令已废弃，可以删掉；`AUTH_SECRET` 如果之前在 `FAMILY_PIN` 里配过旧值，
建议换一个新的随机串（换了之后成员要重新填一次自己的 AI Key，其他不受影响）。

## 访问控制

- 没登录时 `/actions`、`/api/upload`、`/api/img/*`、`/api/ai-recipe`、`/api/feedback` 全部返回 401；
  静态文件（JS/CSS/菜品图/页面）公开可读，里面没有家里的数据，页面由前端根据 `/api/me` 显示登录/注册页。
- 每个数据操作都会校验当前登录用户的家庭：别人的菜谱、点单、图片改不了也看不到。
- 上传的图片在 KV 元数据里记了家庭 id；账号体系之前的老图没有家庭 id，放行给已登录用户。

`GITHUB_TOKEN` 是 fine-grained token：Resource owner `bajibaji`，只选 `eat` 仓库，
权限给 Contents（Read and write）和 Pull requests（Read and write）。

## 许愿

应用里点「许愿」，填愿望和细说，点「提交愿望」→ 页面 POST 到本站 `/api/feedback` →
Worker 用 `GITHUB_TOKEN` 在本仓库建一个 `feedback/…` 分支、写一个 Markdown 文件、
开一条标题为「愿望：…」的 PR。提交的人不用跳 GitHub、不用登录，提交完当场拿到 PR 链接。

许愿 PR 开出来后可以自动交给 AI 改代码：

- `.github/workflows/wish.yml`：只认标题以「愿望：」开头、head 分支以 `feedback/` 开头的同仓库 PR，`opened` 时触发。
  仓库 Actions secrets 里配 `CLAUDE_CODE_OAUTH_TOKEN`（本地 Claude Code 跑 `claude setup-token` 生成）
  或 `ANTHROPIC_API_KEY` 就会用 `anthropics/claude-code-action@v1` 读愿望、按 `.claude/skills/eat-ui-ux/SKILL.md`
  的规矩改代码、跑 `npm run check` 和 `npm run build:app`、把改动推回同一条 PR 分支并留言；
  两个都没配时只发一条 notice 提示然后跳过（不报红）。工作流传 `github_token: GITHUB_TOKEN`，不用装 Claude GitHub App。
- 本地也可以在 Claude Code 里说「处理许愿」：项目技能 `.claude/skills/eat-wish/SKILL.md` 用 `gh` 把同样的流程走一遍
  （`gh pr list --search "愿望 in:title"` 找打开的愿望 PR → `gh pr checkout` → 改代码 → check/build → push 回原分支 → `gh pr comment` 留言 → 切回 main）。
  两条路都只把改动推到愿望 PR 分支，不合并，等你看过再合并。

## AI 菜谱

- **谁用谁的额度**：只有站长（部署者）走 Cloudflare 里配的 `DEEPSEEK_API_KEY`。
  其他成员要用 AI，得在「我的」或 AI 面板里填自己的 DeepSeek API Key（AES-GCM 加密存
  `users.ai_key_enc`，只回显尾号），用它自己的 key 调 AI、花自己的额度；不填就没有 AI，
  其他功能照常。普通成员没配 key 时接口返回 403 `{code: "need_ai_key"}`，前端引导填 key。
- 菜谱页「AI 写菜谱」打开聊天面板：说想吃什么（人数、口味、时间、忌口都行），也可以点「＋图」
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

菜谱和点单都在 D1：`dishes`、`orders`<sub>、`order_items`、`ingredient_checks`</sub>（按 `family_id` 隔离），
`families`、`users`、`sessions`。旧的 Muse 空间数据不会自动迁移过来；要保留可以在空间里导出后
按 `migrations/0001_init.sql` 的表结构导入，或在新站里重新添加。

旧的 `drizzle/`、`server/` 是早期空间版存档，和 Worker 版无关。

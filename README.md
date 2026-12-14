# 家庭点餐

家里两个人共用的点餐小站：菜谱按人分、各自添加，人人都能点菜、做菜、打勾、看记录。

## 部署（Cloudflare）

本仓库已连到 Cloudflare 的 Worker 项目 `eat`，部署命令 `npx wrangler deploy`，推到 main 就会自动部署。Cloudflare 的构建步骤会跑 `npm run build`：成品已构建好放在 `public/` 里，`package.json` 的 build 脚本只校验成品文件在不在，不从源码重新构建（缺了这个脚本，2026-12-14 的一次构建报 `Missing script: "build"` 失败）。

- `public/` — 构建好的成品站（静态文件）。26 张菜品图以 data URI 内联在 JS 里，所以仓库里没有单独的图片文件。
- `worker.js` — 部署入口：普通访问发 `public/` 的静态文件；`/actions` 数据请求转发回数据后端；`/api/feedback` 用 Cloudflare 密钥 `GITHUB_TOKEN` 自动在本仓库生成许愿 PR（见下面「许愿」一节）。
- `wrangler.jsonc` — Worker 配置（name=eat，assets 指向 `./public`）。
- `client/`、`server/`、`drizzle/` — 应用源码（Muse 空间版的同一份代码；菜品原图在空间里，仓库源码不带二进制图）。

## 依赖说明（为什么 Cloudflare 能装通）

`package.json` 里所有依赖都是 npm 官方源的正式版本号，`bun install` 可以直接装通。注意两点：

- 空间内部构建用的清单带本机 `file:` 路径（Muse 运行时专用），**不能**原样放进本仓库——2026-12-14 的一次 Cloudflare 构建就是这样失败的（`@hatch/space-sdk`、`three`、`gsap` 等报 ENOENT）。本仓库的清单已换成对应的官方版本号：three 0.180.0、gsap 3.13.0、motion 15.0.2、lenis 1.3.30、@heroui/react 与 @heroui/styles 3.2.9、@types/three 0.180.0 等，并删掉了整段只对本机路径生效的 `overrides`。
- `@hatch/space-sdk` 是 Muse 内部包、没有发布到 npm，所以清单里不列它。Cloudflare 只部署 `public/` 成品、不从源码构建，用不到它；源码里的 import 保留原样，仅供在 Muse 空间里构建时使用。

## 共用数据

菜谱和点单数据保存在 Muse 空间的数据库里，没有搬家：两台手机在空间里打开，看到的是同一份。
Cloudflare 版要共用同一份数据，需要在 `worker.js` 顶部把 `BACKEND` 填成空间的公开访问地址，`/actions` 就会转发回去；没填之前 Cloudflare 版的数据接口返回 503，页面功能以空间版为准。

## 许愿（自动生成 PR）

应用里点「许愿」，填好愿望点「提交愿望」，页面把内容 POST 到本站的 `/api/feedback`；`worker.js` 收到后用 GitHub 令牌调 GitHub API，在本仓库自动建一个 `feedback/…` 分支、把愿望写成 `feedback/` 下的一个 Markdown 文件、再开一个标题为「愿望：…」的 PR，成为一条具体工作事项。提交的人不用跳 GitHub 页面、不用再登录，提交完当场拿到 PR 链接。PR 以令牌所属账号（bajibaji）的名义创建。

### 需要在 Cloudflare 设置的密钥（只做一次）

令牌不写进任何代码，只存 Cloudflare 的加密密钥里：

1. 在 GitHub 生成令牌：GitHub 头像 → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token。Resource owner 选 `bajibaji`，Repository access 只选 `eat`，权限给两项：Contents（Read and write）、Pull requests（Read and write）。生成后复制令牌（只显示一次）。
2. 在 Cloudflare 控制台打开 Worker 项目 `eat` → Settings（设置）→ Variables and Secrets（变量和机密）→ Add（添加）：类型选 Secret（机密），名称填 `GITHUB_TOKEN`，值粘贴上一步的令牌，保存并部署。

没配这个密钥时，`/api/feedback` 返回 503，应用里会提示「许愿接口还没配好」，不会假装提交成功。

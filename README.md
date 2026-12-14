# 家庭点餐

家里两个人共用的点餐小站：菜谱按人分、各自添加，人人都能点菜、做菜、打勾、看记录。

## 部署（Cloudflare）

本仓库已连到 Cloudflare 的 Worker 项目 `eat`，部署命令 `npx wrangler deploy`、无构建命令，推到 main 就会自动部署。

- `public/` — 构建好的成品站（静态文件）。26 张菜品图以 data URI 内联在 JS 里，所以仓库里没有单独的图片文件。
- `worker.js` — 部署入口：普通访问发 `public/` 的静态文件；`/actions` 数据请求转发回数据后端。
- `wrangler.jsonc` — Worker 配置（name=eat，assets 指向 `./public`）。
- `client/`、`server/`、`drizzle/` — 应用源码（Muse 空间版的同一份代码；菜品原图在空间里，仓库源码不带二进制图）。

## 共用数据

菜谱和点单数据保存在 Muse 空间的数据库里，没有搬家：两台手机在空间里打开，看到的是同一份。
Cloudflare 版要共用同一份数据，需要在 `worker.js` 顶部把 `BACKEND` 填成空间的公开访问地址，`/actions` 就会转发回去；没填之前 Cloudflare 版的数据接口返回 503，页面功能以空间版为准。

## 反馈问题

应用里点「反馈问题」，填好标题和情况后点提交，会打开 GitHub 并把内容预填好；以本人登录点一下创建，就在本仓库记一条带 `feedback` 标签的 Issue。

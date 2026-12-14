// 家庭点餐 · Cloudflare 部署入口（Worker 名：eat）
// - 静态成品在 public/（见 wrangler.jsonc 的 assets 配置），普通访问直接发静态文件。
// - /actions 是数据接口：菜谱和点单存在 Muse 空间的数据库里，两台手机共用同一份。
//   把下面 BACKEND 填成空间的公开访问地址（https 开头、末尾不要斜杠），
//   Cloudflare 这边就会把数据请求转发回去，两边看到同一份数据。
//   没填之前 /actions 返回 503，Cloudflare 版暂时看不到数据（在空间里打开不受影响）。

const BACKEND = "";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/actions" || url.pathname.startsWith("/actions/")) {
      if (!BACKEND) {
        return new Response(
          JSON.stringify({ error: "数据后端还没配置：在 worker.js 里填 BACKEND" }),
          {
            status: 503,
            headers: { "content-type": "application/json; charset=utf-8" },
          },
        );
      }
      const target = BACKEND + url.pathname + url.search;
      const headers = new Headers(request.headers);
      headers.delete("host");
      const init = { method: request.method, headers, redirect: "manual" };
      if (request.method !== "GET" && request.method !== "HEAD") {
        init.body = request.body;
        init.duplex = "half";
      }
      return fetch(target, init);
    }
    return env.ASSETS.fetch(request);
  },
};

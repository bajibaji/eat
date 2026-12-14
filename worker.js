// 家庭点餐 · Cloudflare 部署入口（Worker 名：eat）
// - 静态成品在 public/（见 wrangler.jsonc 的 assets 配置），普通访问直接发静态文件。
// - /actions 是数据接口：菜谱和点单存在 Muse 空间的数据库里，两台手机共用同一份。
//   把下面 BACKEND 填成空间的公开访问地址（https 开头、末尾不要斜杠），
//   Cloudflare 这边就会把数据请求转发回去，两边看到同一份数据。
//   没填之前 /actions 返回 503，Cloudflare 版暂时看不到数据（在空间里打开不受影响）。
// - /api/feedback 是反馈接口：应用里填好点「确认提交」就 POST 到这里，
//   本 Worker 用密钥 GITHUB_TOKEN 调 GitHub API，在 bajibaji/eat 自动建分支、
//   把反馈写成 feedback/ 下的一个文件、再开一个 PR，提交人不用跳 GitHub 页面。
//   令牌只放在 Cloudflare 的密钥里（Worker 设置 → 变量和机密 → GITHUB_TOKEN），
//   代码和仓库里都没有；没配密钥时本接口返回 503 并说明原因。

const BACKEND = "";

const GH_OWNER = "bajibaji";
const GH_REPO = "eat";
const GH_BASE = "main";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

/* UTF-8 文本转 base64（GitHub 内容接口要求） */
function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

async function gh(token, path, init = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "eat-feedback-worker",
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data && typeof data.message === "string" ? data.message : `HTTP ${res.status}`;
    throw new Error(`GitHub 接口失败（${path}）：${msg}`);
  }
  return data;
}

async function handleFeedback(request, env) {
  const token = env && env.GITHUB_TOKEN;
  if (!token) {
    return json(
      {
        ok: false,
        error:
          "反馈接口还没配好：请在 Cloudflare 的 eat Worker 设置里加一个密钥 GITHUB_TOKEN（值是 GitHub 令牌），配好后就能自动生成 PR。",
      },
      503,
    );
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ ok: false, error: "提交内容不是有效的 JSON。" }, 400);
  }
  const title = typeof payload?.title === "string" ? payload.title.trim() : "";
  const body = typeof payload?.body === "string" ? payload.body.trim() : "";
  if (!title || !body) return json({ ok: false, error: "标题和具体情况都要填。" }, 400);
  if (title.length > 120 || body.length > 4000) {
    return json({ ok: false, error: "内容太长了，删短一点再提交。" }, 400);
  }
  const field = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
  const page = field(payload.page, 60);
  const version = field(payload.version, 60);
  const userAgent = field(payload.userAgent, 300);
  const screen = field(payload.screen, 40);

  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const rand = Math.random().toString(36).slice(2, 6);
  const branch = `feedback/${stamp}-${rand}`;
  const filePath = `feedback/${stamp}-${rand}.md`;
  const content = [
    `# 反馈：${title}`,
    "",
    body,
    "",
    "——",
    `- 提交时间：${now.toISOString()}`,
    `- 页面：${page || "（未提供）"}`,
    `- 版本：${version || "（未提供）"}`,
    `- 设备：${userAgent || "（未提供）"}`,
    `- 屏幕：${screen || "（未提供）"}`,
    "",
    "由应用内「反馈问题」自动提交，Cloudflare Worker 代建 PR。",
    "",
  ].join("\n");

  try {
    const repoPath = `/repos/${GH_OWNER}/${GH_REPO}`;
    const ref = await gh(token, `${repoPath}/git/ref/heads/${GH_BASE}`);
    const baseSha = ref && ref.object && ref.object.sha;
    if (!baseSha) throw new Error(`拿不到 ${GH_BASE} 分支的最新提交。`);
    await gh(token, `${repoPath}/git/refs`, {
      method: "POST",
      body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: baseSha }),
    });
    await gh(token, `${repoPath}/contents/${filePath}`, {
      method: "PUT",
      body: JSON.stringify({
        message: `反馈：${title}`,
        content: toBase64(content),
        branch,
      }),
    });
    const pr = await gh(token, `${repoPath}/pulls`, {
      method: "POST",
      body: JSON.stringify({
        title: `反馈：${title}`,
        head: branch,
        base: GH_BASE,
        body: content,
      }),
    });
    return json({ ok: true, prNumber: pr.number, prUrl: pr.html_url });
  } catch (e) {
    return json(
      { ok: false, error: e instanceof Error ? e.message : "生成 PR 失败，再试一次。" },
      502,
    );
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/feedback") {
      if (request.method !== "POST") {
        return json({ ok: false, error: "这个接口只收 POST 提交。" }, 405);
      }
      return handleFeedback(request, env);
    }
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

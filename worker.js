// 家庭点餐 · Cloudflare 部署入口（Worker 名：eat）
// - 静态成品在 public/，普通访问直接发静态文件。
// - /actions 是数据接口：菜谱、点单存在 D1（绑定名 DB），三台手机看到同一份。
// - /api/upload 收用户上传的菜品图，压缩后的 webp 存 KV（绑定名 IMAGES），
//   /api/img/<key> 直接返回图片，带长缓存。
// - /api/ai-recipe 调 DeepSeek 生成/修改菜谱，密钥放 Cloudflare 的 DEEPSEEK_API_KEY。
// - /api/feedback 是许愿接口：应用里填好愿望点「提交愿望」就 POST 到这里，
//   本 Worker 用密钥 GITHUB_TOKEN 调 GitHub API，在 bajibaji/eat 自动建分支、
//   把愿望写成 feedback/ 下的一个文件、再开一个 PR，提交人不用跳 GitHub 页面。

const GH_OWNER = "bajibaji";
const GH_REPO = "eat";
const GH_BASE = "main";

const MEALS = ["早餐", "午餐", "晚餐"];
const CATEGORIES = ["荤菜", "素菜", "汤", "主食", "凉菜"];
const STATUSES = ["待做", "做着呢", "开饭了", "已取消"];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

/* 本地开发（wrangler dev --local）读不到 Cloudflare 上的密钥，提示里说清楚该怎么办 */
function isLocalRequest(request) {
  const h = new URL(request.url).hostname;
  return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
}

/* ---------- 家庭口令（外人不登录进不来） ---------- */

/* 只在 Cloudflare 设置 FAMILY_PIN 后生效；没设时不锁，方便首次部署自测。
   cookie 是「时间戳.HMAC 签名」，30 天有效，改口令后旧 cookie 全部失效。 */
const AUTH_COOKIE = "eat_pass";
const AUTH_DAYS = 30;

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    try {
      out[k] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      out[k] = part.slice(i + 1).trim();
    }
  }
  return out;
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function authSecret(env) {
  return env.AUTH_SECRET || env.FAMILY_PIN || "";
}

async function isAuthed(request, env) {
  if (!env.FAMILY_PIN) return true;
  const raw = parseCookies(request.headers.get("cookie"))[AUTH_COOKIE];
  if (!raw) return false;
  const dot = raw.indexOf(".");
  if (dot < 0) return false;
  const ts = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const age = Date.now() - Number(ts);
  if (!Number.isFinite(age) || age < 0 || age > AUTH_DAYS * 86400000) return false;
  return safeEqual(sig, await hmac(authSecret(env), `eat:${ts}`));
}

function isStaticAsset(pathname) {
  return (
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/dishes/") ||
    /\.(?:js|mjs|css|jpg|jpeg|png|webp|svg|ico|txt|map)$/i.test(pathname)
  );
}

function loginPage() {
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="color-scheme" content="light dark" />
<title>家庭点餐</title>
<style>
  :root { color-scheme: light dark; --bg:#f4f0fc; --card:#fff; --ink:#241533; --dim:#7d6f9e; --line:#ddd0f5; --purple:#6c2bd9; --soft:#ece4fa; }
  @media (prefers-color-scheme: dark) { :root { --bg:#160b26; --card:#241538; --ink:#f2ecff; --dim:#ab9ccb; --line:#402a63; --purple:#a678ff; --soft:#2e1c47; } }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body { display: grid; place-items: center; padding: 24px; background: radial-gradient(circle at 50% 0%, var(--soft), var(--bg) 62%); color: var(--ink); font-family: system-ui, "PingFang SC", "Microsoft YaHei", sans-serif; }
  main { width: 100%; max-width: 390px; background: var(--card); border-radius: 28px; padding: 28px 24px; box-shadow: 0 24px 60px -28px rgba(30,16,54,.55); border: 1px solid var(--line); }
  .badge { display: inline-grid; place-items: center; width: 56px; height: 56px; border-radius: 20px; background: var(--purple); color: #fff; font-size: 28px; font-weight: 800; margin-bottom: 16px; }
  h1 { margin: 0 0 6px; font-size: 30px; letter-spacing: -.02em; }
  p { margin: 0 0 20px; color: var(--dim); font-size: 16px; line-height: 1.55; }
  label { display: block; font-size: 16px; font-weight: 700; margin-bottom: 8px; }
  input { width: 100%; min-height: 52px; padding: 0 16px; border-radius: 16px; border: 1px solid var(--line); background: var(--soft); color: var(--ink); font-size: 20px; letter-spacing: .18em; outline: none; }
  input:focus { border-color: var(--purple); box-shadow: 0 0 0 3px color-mix(in srgb, var(--purple) 22%, transparent); }
  button { width: 100%; min-height: 52px; margin-top: 14px; border: 0; border-radius: 999px; background: var(--purple); color: #fff; font-size: 18px; font-weight: 800; cursor: pointer; }
  button:disabled { opacity: .55; }
  .err { min-height: 24px; margin: 12px 0 0; color: #d92b1c; font-size: 15px; font-weight: 600; }
  @media (prefers-color-scheme: dark) { .err { color: #ff8a7a; } }
</style>
</head>
<body>
<main>
  <div class="badge" aria-hidden>饭</div>
  <h1>家庭点餐</h1>
  <p>这站只给自家人用。输入家里的口令，这台设备 30 天内不用再输。</p>
  <form id="f">
    <label for="pin">家庭口令</label>
    <input id="pin" inputmode="numeric" autocomplete="current-password" placeholder="••••••" required autofocus />
    <button id="go">进门</button>
    <p class="err" id="err" role="alert"></p>
  </form>
</main>
<script>
  var f = document.getElementById("f"), pin = document.getElementById("pin"), err = document.getElementById("err"), go = document.getElementById("go");
  f.addEventListener("submit", async function (e) {
    e.preventDefault();
    err.textContent = "";
    go.disabled = true;
    try {
      var r = await fetch("/api/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: pin.value }) });
      if (r.ok) { location.reload(); return; }
      var d = await r.json().catch(function () { return {}; });
      err.textContent = d.error || "口令不对，再试一次。";
      pin.select();
    } catch (e2) {
      err.textContent = "没连上，检查网络再试。";
    } finally {
      go.disabled = false;
    }
  });
</script>
</body>
</html>`;
  return new Response(html, {
    status: 401,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

async function handleLogin(request, env) {
  if (request.method !== "POST") return json({ error: "这个接口只收 POST。" }, 405);
  if (!env.FAMILY_PIN) return json({ error: "还没设置家庭口令，先让管理员在 Cloudflare 配 FAMILY_PIN。" }, 503);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "提交内容不对。" }, 400);
  }
  const pin = typeof body?.pin === "string" ? body.pin.trim() : "";
  if (!safeEqual(pin, env.FAMILY_PIN)) {
    // 慢一点，挡住连续猜口令
    await new Promise((r) => setTimeout(r, 500));
    return json({ error: "口令不对，再试一次。" }, 401);
  }
  const ts = String(Date.now());
  const sig = await hmac(authSecret(env), `eat:${ts}`);
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "set-cookie": `${AUTH_COOKIE}=${ts}.${sig}; Path=/; Max-Age=${AUTH_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}

function logout() {
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "set-cookie": `${AUTH_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}

/* ---------- 参数校验 ---------- */

function text(v, max) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}
function intIn(v, min, max, fallback) {
  const n = typeof v === "number" ? Math.round(v) : Number.parseInt(v, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
function dishFields(args) {
  const name = text(args?.name, 30);
  if (!name) throw new HttpError(400, "先写菜名。");
  return {
    name,
    category: CATEGORIES.includes(args?.category) ? args.category : "荤菜",
    ingredients: text(args?.ingredients, 500),
    steps: text(args?.steps, 1500),
    minutes: intIn(args?.minutes, 1, 600, 20),
    spice: intIn(args?.spice, 0, 3, 0),
    owner: text(args?.owner, 12),
    // undefined = 这次没动图片；"" = 明确清空；/api/img/… = 用新上传的图
    image:
      typeof args?.image === "string"
        ? /^\/api\/img\/[0-9a-z/-]+$/.test(args.image)
          ? args.image
          : ""
        : undefined,
  };
}

/* ---------- 数据接口 ---------- */

async function getState(env) {
  const [d, o, i, c] = await env.DB.batch([
    env.DB.prepare("SELECT * FROM dishes ORDER BY favorite DESC, id ASC"),
    env.DB.prepare("SELECT * FROM orders ORDER BY id DESC LIMIT 100"),
    env.DB.prepare("SELECT * FROM order_items ORDER BY id ASC"),
    env.DB.prepare("SELECT * FROM ingredient_checks"),
  ]);
  const dishRows = d.results ?? [];
  const orderRows = o.results ?? [];
  const itemRows = i.results ?? [];
  const checkRows = c.results ?? [];

  const times = new Map();
  for (const it of itemRows) {
    if (it.dish_id != null) times.set(it.dish_id, (times.get(it.dish_id) ?? 0) + 1);
  }
  const dishById = new Map(dishRows.map((r) => [r.id, r]));

  const itemsByOrder = new Map();
  for (const it of itemRows) {
    const list = itemsByOrder.get(it.order_id) ?? [];
    const dish = it.dish_id != null ? dishById.get(it.dish_id) : undefined;
    list.push({
      id: it.id,
      dishId: it.dish_id,
      dishName: it.dish_name,
      qty: it.qty,
      note: it.note,
      done: it.done === 1,
      ingredients: dish?.ingredients ?? "",
      steps: dish?.steps ?? "",
      minutes: dish?.minutes ?? null,
      image: dish?.image ?? "",
    });
    itemsByOrder.set(it.order_id, list);
  }

  const checksByOrder = new Map();
  for (const ck of checkRows) {
    if (ck.checked !== 1) continue;
    const list = checksByOrder.get(ck.order_id) ?? [];
    list.push(ck.ingredient);
    checksByOrder.set(ck.order_id, list);
  }

  return {
    dishes: dishRows.map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      ingredients: r.ingredients,
      steps: r.steps,
      minutes: r.minutes,
      spice: r.spice,
      owner: r.owner,
      favorite: r.favorite === 1,
      timesOrdered: times.get(r.id) ?? 0,
      image: r.image ?? "",
    })),
    orders: orderRows.map((r) => ({
      id: r.id,
      mealDate: r.meal_date,
      meal: r.meal,
      orderedBy: r.ordered_by,
      note: r.note,
      status: r.status,
      rating: r.rating,
      createdAt: new Date(r.created_at).toISOString(),
      items: itemsByOrder.get(r.id) ?? [],
      checkedIngredients: checksByOrder.get(r.id) ?? [],
    })),
  };
}

async function addDish(env, args) {
  const f = dishFields(args);
  const row = await env.DB.prepare(
    "INSERT INTO dishes (name, category, ingredients, steps, minutes, spice, owner, favorite, image, created_at) VALUES (?,?,?,?,?,?,?,0,?,?)",
  )
    .bind(f.name, f.category, f.ingredients, f.steps, f.minutes, f.spice, f.owner, f.image ?? "", Date.now())
    .run();
  return { id: row.meta.last_row_id };
}

async function updateDish(env, args) {
  const id = intIn(args?.id, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!id) throw new HttpError(400, "找不到这道菜。");
  const f = dishFields(args);
  const exists = await env.DB.prepare("SELECT image FROM dishes WHERE id = ?").bind(id).first();
  if (!exists) throw new HttpError(404, "这道菜已经不在了。");
  // 没传新图就保留原来的图；传了空字符串才是明确清空
  const image = f.image === undefined ? exists.image || "" : f.image;
  await env.DB.prepare(
    "UPDATE dishes SET name=?, category=?, ingredients=?, steps=?, minutes=?, spice=?, owner=?, image=? WHERE id=?",
  )
    .bind(f.name, f.category, f.ingredients, f.steps, f.minutes, f.spice, f.owner, image, id)
    .run();
  return { ok: true };
}

async function deleteDish(env, args) {
  const id = intIn(args?.id, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!id) throw new HttpError(400, "找不到这道菜。");
  await env.DB.prepare("DELETE FROM dishes WHERE id = ?").bind(id).run();
  return { ok: true };
}

async function toggleFavorite(env, args) {
  const id = intIn(args?.id, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!id) throw new HttpError(400, "找不到这道菜。");
  await env.DB.prepare("UPDATE dishes SET favorite = ? WHERE id = ?")
    .bind(args?.favorite ? 1 : 0, id)
    .run();
  return { ok: true };
}

async function placeOrder(env, args) {
  const mealDate = text(args?.mealDate, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(mealDate)) throw new HttpError(400, "日期不对。");
  const meal = MEALS.includes(args?.meal) ? args.meal : "晚餐";
  const orderedBy = text(args?.orderedBy, 12);
  if (!orderedBy) throw new HttpError(400, "先选你是谁。");
  const note = text(args?.note, 200);
  const rawItems = Array.isArray(args?.items) ? args.items.slice(0, 20) : [];
  if (rawItems.length === 0) throw new HttpError(400, "至少点一道菜。");

  const resolved = [];
  for (const it of rawItems) {
    const dishName = text(it?.dishName, 30);
    if (!dishName) continue;
    let dishId = Number.isInteger(it?.dishId) ? it.dishId : null;
    if (dishId == null && it?.newDish) {
      const nf = dishFields({ ...it.newDish, owner: it.newDish.owner || orderedBy });
      const existing = await env.DB.prepare("SELECT id FROM dishes WHERE name = ?").bind(nf.name).first();
      if (existing) {
        dishId = existing.id;
      } else {
        const row = await env.DB.prepare(
          "INSERT INTO dishes (name, category, ingredients, steps, minutes, spice, owner, favorite, image, created_at) VALUES (?,?,?,?,?,?,?,0,?,?)",
        )
          .bind(nf.name, nf.category, nf.ingredients, nf.steps, nf.minutes, nf.spice, nf.owner, nf.image ?? "", Date.now())
          .run();
        dishId = row.meta.last_row_id;
      }
    }
    resolved.push({
      dishId,
      dishName,
      qty: intIn(it?.qty, 1, 9, 1),
      note: text(it?.note, 60),
    });
  }
  if (resolved.length === 0) throw new HttpError(400, "至少点一道菜。");

  const order = await env.DB.prepare(
    "INSERT INTO orders (meal_date, meal, ordered_by, note, status, rating, created_at) VALUES (?,?,?,?,'待做',0,?)",
  )
    .bind(mealDate, meal, orderedBy, note, Date.now())
    .run();
  const orderId = order.meta.last_row_id;
  await env.DB.batch(
    resolved.map((it) =>
      env.DB.prepare(
        "INSERT INTO order_items (order_id, dish_id, dish_name, qty, note, done) VALUES (?,?,?,?,?,0)",
      ).bind(orderId, it.dishId, it.dishName, it.qty, it.note),
    ),
  );
  return { id: orderId };
}

async function setOrderStatus(env, args) {
  const id = intIn(args?.id, 1, Number.MAX_SAFE_INTEGER, 0);
  const status = STATUSES.includes(args?.status) ? args.status : "";
  if (!id || !status) throw new HttpError(400, "这单状态不对。");
  await env.DB.prepare("UPDATE orders SET status = ?, finished_at = ? WHERE id = ?")
    .bind(status, status === "开饭了" ? Date.now() : null, id)
    .run();
  return { ok: true };
}

async function toggleItemDone(env, args) {
  const itemId = intIn(args?.itemId, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!itemId) throw new HttpError(400, "找不到这道菜。");
  await env.DB.prepare("UPDATE order_items SET done = ? WHERE id = ?")
    .bind(args?.done ? 1 : 0, itemId)
    .run();
  return { ok: true };
}

async function rateOrder(env, args) {
  const id = intIn(args?.id, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!id) throw new HttpError(400, "找不到这单。");
  await env.DB.prepare("UPDATE orders SET rating = ? WHERE id = ?")
    .bind(intIn(args?.rating, 0, 5, 0), id)
    .run();
  return { ok: true };
}

async function deleteOrder(env, args) {
  const id = intIn(args?.id, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!id) throw new HttpError(400, "找不到这单。");
  await env.DB.batch([
    env.DB.prepare("DELETE FROM order_items WHERE order_id = ?").bind(id),
    env.DB.prepare("DELETE FROM ingredient_checks WHERE order_id = ?").bind(id),
    env.DB.prepare("DELETE FROM orders WHERE id = ?").bind(id),
  ]);
  return { ok: true };
}

async function toggleIngredient(env, args) {
  const orderId = intIn(args?.orderId, 1, Number.MAX_SAFE_INTEGER, 0);
  const ingredient = text(args?.ingredient, 40);
  if (!orderId || !ingredient) throw new HttpError(400, "食材不对。");
  const checked = args?.checked ? 1 : 0;
  const row = await env.DB.prepare(
    "SELECT id FROM ingredient_checks WHERE order_id = ? AND ingredient = ?",
  )
    .bind(orderId, ingredient)
    .first();
  if (row) {
    await env.DB.prepare("UPDATE ingredient_checks SET checked = ? WHERE id = ?")
      .bind(checked, row.id)
      .run();
  } else {
    await env.DB.prepare(
      "INSERT INTO ingredient_checks (order_id, ingredient, checked) VALUES (?,?,?)",
    )
      .bind(orderId, ingredient, checked)
      .run();
  }
  return { ok: true };
}

async function renameOwner(env, args) {
  const from = text(args?.from, 12);
  const to = text(args?.to, 12);
  if (!from || !to) throw new HttpError(400, "名字不能为空。");
  if (from !== to) {
    await env.DB.batch([
      env.DB.prepare("UPDATE dishes SET owner = ? WHERE owner = ?").bind(to, from),
      env.DB.prepare("UPDATE orders SET ordered_by = ? WHERE ordered_by = ?").bind(to, from),
    ]);
  }
  return { ok: true };
}

const ACTIONS = {
  getState,
  addDish,
  updateDish,
  deleteDish,
  toggleFavorite,
  placeOrder,
  setOrderStatus,
  toggleItemDone,
  rateOrder,
  deleteOrder,
  toggleIngredient,
  renameOwner,
};

async function handleActions(request, env) {
  if (request.method !== "POST") return json({ error: "这个接口只收 POST。" }, 405);
  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "提交内容不是有效的 JSON。" }, 400);
  }
  const action = payload?.action;
  const fn = typeof action === "string" ? ACTIONS[action] : undefined;
  if (!fn) return json({ error: `未知操作：${String(action)}` }, 400);
  try {
    return json(await fn(env, payload?.args ?? {}));
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error("action failed", action, e);
    return json({ error: "服务器出错了，再试一次。" }, 500);
  }
}

/* ---------- 图片上传（KV） ---------- */

async function handleUpload(request, env) {
  if (request.method !== "POST") return json({ error: "这个接口只收 POST。" }, 405);
  if (!env.IMAGES) return json({ error: "图片存储还没配好（缺 KV 绑定 IMAGES）。" }, 503);
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "上传内容不对。" }, 400);
  }
  const file = form.get("file");
  if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
    return json({ error: "没有收到图片。" }, 400);
  }
  const type = typeof file.type === "string" ? file.type : "";
  if (!type.startsWith("image/")) return json({ error: "只能传图片。" }, 400);
  if (file.size > 8 * 1024 * 1024) return json({ error: "图片太大了，换一张小点的。" }, 413);

  const key = `dish/${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
  await env.IMAGES.put(key, await file.arrayBuffer(), { metadata: { contentType: type } });
  return json({ url: `/api/img/${key}` });
}

async function handleImage(request, env, url) {
  const key = url.pathname.slice("/api/img/".length);
  if (!/^dish\/[0-9a-z-]+$/.test(key)) return new Response("not found", { status: 404 });
  const got = await env.IMAGES.getWithMetadata(key, "arrayBuffer");
  if (!got.value) return new Response("not found", { status: 404 });
  return new Response(got.value, {
    headers: {
      "content-type": got.metadata?.contentType ?? "image/webp",
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
}

/* ---------- AI 菜谱（DeepSeek 官方 Chat Completions：思考模式 + JSON 输出 + 图像理解 + 流式） ---------- */

const AI_SYSTEM = `你是「家庭点餐」小站里的菜谱助手。用户会用聊天的方式提需求：想吃什么、口味、几个人吃、多少时间、忌口，也可能让你改刚刚那道菜；有时还会发一张图片（冰箱里的食材、想复刻的菜、菜谱截图），你要先看懂图片再给菜谱。
请只输出一个 JSON 对象，不要 markdown、不要代码块、不要多余文字：
{
  "reply": "一两句中文，像家里人说话一样，确认你理解了什么；需要时问一个关键问题",
  "dish": {
    "name": "菜名，不超过 20 字",
    "category": "荤菜、素菜、汤、主食、凉菜 五选一",
    "ingredients": "食材和用量，用中文顿号「、」隔开",
    "steps": "做法，一行一步，用换行分隔，3 到 6 步，具体到火候和时间",
    "minutes": 预计总分钟数（整数）,
    "spice": 辣度 0 到 3 的整数（0 不辣、1 微辣、2 中辣、3 很辣）
  }
}
dish 必须完整、能直接照着做。用户如果只是在问问题，就给一个最贴近他需求的建议菜。用户如果让你改上一版菜谱，保留没提到的部分，只改他说的。`;

/* 官方用户元信息标记：告诉模型今天几号、星期几、用的中文。紧跟在该轮 user 消息前面 */
function aiReminder() {
  const t = new Date(Date.now() + 8 * 3600 * 1000);
  const y = t.getUTCFullYear();
  const mo = String(t.getUTCMonth() + 1).padStart(2, "0");
  const d = String(t.getUTCDate()).padStart(2, "0");
  const wd = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"][t.getUTCDay()];
  return `${y}-${mo}-${d},${wd},,App,中文`;
}

const AI_IMAGE_RE = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

/* user 消息内容：纯文字，或 [文字, 图片]（图片走 base64 data URL，detail=low 省 token） */
function normalizeAiUserContent(content) {
  if (typeof content === "string") return content.trim().slice(0, 2000);
  if (!Array.isArray(content)) return "";
  const texts = [];
  let image = "";
  for (const p of content.slice(0, 6)) {
    if (p?.type === "text" && typeof p.text === "string" && p.text.trim()) {
      texts.push(p.text.trim().slice(0, 2000));
    } else if (p?.type === "image_url" && !image && typeof p.image_url?.url === "string") {
      const url = p.image_url.url;
      if (url.length <= 2_500_000 && AI_IMAGE_RE.test(url)) image = url;
    }
  }
  const text = texts.join("\n").slice(0, 2000);
  if (!image) return text;
  const parts = [];
  if (text) parts.push({ type: "text", text });
  parts.push({ type: "image_url", image_url: { url: image, detail: "low" } });
  return parts;
}

/* 按官方多轮对话拼接：system 固定在前（吃前缀缓存），历史 assistant 原样回传 content；
   不带 tools 时 reasoning_content 不需要回传，传了也会被忽略。
   图片只保留最近 2 张，更早的换成文字占位，省 token。 */
function buildAiMessages(history, withReminder) {
  const prepared = [];
  for (const m of history) {
    if (m?.role === "assistant") {
      const c = typeof m.content === "string" ? m.content.trim().slice(0, 8000) : "";
      if (c) prepared.push({ kind: "assistant", content: c });
    } else if (m?.role === "user") {
      const content = normalizeAiUserContent(m.content);
      if (content) prepared.push({ kind: "user", content });
    }
  }
  let budget = 2;
  for (let i = prepared.length - 1; i >= 0; i--) {
    const it = prepared[i];
    if (it.kind !== "user" || !Array.isArray(it.content)) continue;
    if (budget > 0) {
      budget -= 1;
      continue;
    }
    const t = it.content
      .filter((p) => p.type === "text")
      .map((p) => p.text)
      .join("\n");
    it.content = t ? `${t}\n（上面还发过一张图，这里省略了）` : "（发过一张图）";
  }
  const out = [{ role: "system", content: AI_SYSTEM }];
  const reminder = withReminder ? aiReminder() : "";
  for (const it of prepared) {
    if (it.kind === "user") {
      if (withReminder) out.push({ role: "latest_reminder", content: reminder });
      out.push({ role: "user", content: it.content });
    } else {
      out.push({ role: "assistant", content: it.content });
    }
  }
  return out;
}

function aiErrorMessage(status, raw) {
  let data = null;
  try {
    data = JSON.parse(raw);
  } catch {
    /* 上游有时回纯文本/HTML，下面统一收拾 */
  }
  const trimmed = raw.trimStart();
  const msg =
    data?.error?.message ||
    data?.message ||
    (trimmed.startsWith("<")
      ? `AI 服务返回 ${status}（服务地址或密钥可能不对，也可能是这个服务不让服务器端调用）`
      : trimmed.replace(/\s+/g, " ").slice(0, 200)) ||
    `AI 服务返回 ${status}`;
  return `AI 生成失败：${msg}`;
}

async function handleAi(request, env) {
  if (request.method !== "POST") return json({ error: "这个接口只收 POST。" }, 405);
  // 两个名字都认：控制台里常见的 DEEPSEEK_API_KEY 和 DEEPSEEK_APIKEY
  const key = env.DEEPSEEK_API_KEY || env.DEEPSEEK_APIKEY;
  if (!key) {
    return json(
      {
        error: isLocalRequest(request)
          ? "本地开发服务读不到 Cloudflare 上的 AI 密钥：在项目根目录建一个 .dev.vars 文件，写一行 DEEPSEEK_APIKEY=你的Key（这个文件不进 Git），重启 wrangler dev 就好；线上站点不受影响。"
          : "AI 还没配好：请在 Cloudflare 的 eat Worker 设置里加一个密钥 DEEPSEEK_API_KEY（或 DEEPSEEK_APIKEY，值是 DeepSeek 的 API Key），配好就能直接聊着写菜谱。",
      },
      503,
    );
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "提交内容不是有效的 JSON。" }, 400);
  }
  const history = Array.isArray(body?.messages) ? body.messages.slice(-12) : [];
  const hasUser = history.some((m) => m?.role === "user" && normalizeAiUserContent(m.content) !== "");
  if (!hasUser) return json({ error: "先说说想吃什么。" }, 400);

  // OpenAI 兼容接口：默认走 www.cctq.ai（cn.cctq.ai 同样可用），可用 AI_BASE_URL / AI_MODEL 覆盖
  const baseUrl = (env.AI_BASE_URL || "https://www.cctq.ai/v1").replace(/\/$/, "");
  // 只用 flash（中转站上的模型名是 deepseek-v4.1-flash，即官方的 deepseek-flash）
  const model = env.AI_MODEL || "deepseek-v4.1-flash";
  const headers = {
    "content-type": "application/json",
    authorization: `Bearer ${key}`,
    accept: "text/event-stream",
    // 有些 OpenAI 兼容代理会拦没有浏览器 UA 的请求
    "user-agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    origin: new URL(baseUrl).origin,
    referer: `${new URL(baseUrl).origin}/`,
  };

  /* 官方默认开启思考模式（effort 默认 high），显式写出来：
     thinking.enabled + reasoning_effort=high；思维链从 reasoning_content 流式返回。
     思考模式下 temperature 不生效，所以不传。
     中转站如果不认某个扩展字段（400/422），逐级降级再试，保证还能用。 */
  const variants = [];
  // 官方的 latest_reminder 用户元信息标记：当前中转站会把它当乱码喂给模型，所以默认不发；
  // 以后直连官方 API 时设 AI_REMINDER=1 打开
  if (env.AI_REMINDER === "1") variants.push({ reminder: true, thinking: true });
  variants.push({ reminder: false, thinking: true }, { reminder: false, thinking: false });
  let lastError = "AI 生成失败，再试一次。";
  for (const v of variants) {
    const payload = {
      model,
      messages: buildAiMessages(history, v.reminder),
      response_format: { type: "json_object" },
      max_tokens: 8192,
      stream: true,
      stream_options: { include_usage: true },
    };
    if (v.thinking) {
      payload.thinking = { type: "enabled" };
      payload.reasoning_effort = "high";
    }
    let res;
    try {
      res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
    } catch {
      return json({ error: "没连上 AI 服务，检查一下网络再试。" }, 502);
    }
    if (res.ok) {
      // 上游 SSE 原样透传给前端，由前端自己解析 reasoning_content / content 增量
      return new Response(res.body, {
        status: 200,
        headers: {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
        },
      });
    }
    const raw = await res.text().catch(() => "");
    lastError = aiErrorMessage(res.status, raw);
    // 只有 400/422（参数或消息格式不认）才降级重试；鉴权、限流、服务端错误直接报
    if (res.status !== 400 && res.status !== 422) break;
  }
  return json({ error: lastError }, 502);
}

/* ---------- 许愿（自动生成 PR） ---------- */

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
        error: isLocalRequest(request)
          ? "本地开发服务读不到 Cloudflare 上的密钥 GITHUB_TOKEN（两边的钥匙串不互通）：在项目根目录建一个 .dev.vars 文件，写一行 GITHUB_TOKEN=你的GitHub令牌（这个文件不进 Git），重启 wrangler dev 就好；线上站点不受影响。"
          : "许愿接口还没配好：请在 Cloudflare 的 eat Worker 设置里加一个密钥 GITHUB_TOKEN（值是 GitHub 令牌），配好后就能自动生成 PR。",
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
  if (!title || !body) return json({ ok: false, error: "愿望和细说都要填。" }, 400);
  if (title.length > 120 || body.length > 4000) {
    return json({ ok: false, error: "内容太长了，删短一点再提交。" }, 400);
  }
  const field = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
  const page = field(payload.page, 60);
  const version = field(payload.version, 60);

  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const rand = Math.random().toString(36).slice(2, 6);
  const branch = `feedback/${stamp}-${rand}`;
  const filePath = `feedback/${stamp}-${rand}.md`;
  const content = [
    `# 愿望：${title}`,
    "",
    body,
    "",
    "——",
    `- 提交时间：${now.toISOString()}`,
    `- 页面：${page || "（未提供）"}`,
    `- 版本：${version || "（未提供）"}`,
    "",
    "由应用内「许愿」自动提交，Cloudflare Worker 代建 PR。",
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
        message: `愿望：${title}`,
        content: toBase64(content),
        branch,
      }),
    });
    const pr = await gh(token, `${repoPath}/pulls`, {
      method: "POST",
      body: JSON.stringify({
        title: `愿望：${title}`,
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
    if (url.pathname === "/api/login") return handleLogin(request, env);
    if (url.pathname === "/api/logout") return logout();

    /* 外人没有口令：接口一律 401，页面给登录页；只放行 JS/CSS/图片这些不含数据的静态文件 */
    if (!(await isAuthed(request, env))) {
      if (
        url.pathname.startsWith("/api/") ||
        url.pathname === "/actions" ||
        url.pathname.startsWith("/actions/")
      ) {
        return json({ error: "先输入家庭口令。" }, 401);
      }
      if (!isStaticAsset(url.pathname)) return loginPage();
      return env.ASSETS.fetch(request);
    }

    if (url.pathname === "/api/feedback") {
      if (request.method !== "POST") {
        return json({ ok: false, error: "这个接口只收 POST 提交。" }, 405);
      }
      return handleFeedback(request, env);
    }
    if (url.pathname === "/api/upload") return handleUpload(request, env);
    if (url.pathname.startsWith("/api/img/")) return handleImage(request, env, url);
    if (url.pathname === "/api/ai-recipe") return handleAi(request, env);
    if (url.pathname === "/actions" || url.pathname.startsWith("/actions/")) {
      return handleActions(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};

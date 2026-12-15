const GH_OWNER = "bajibaji";
const GH_REPO = "eat";
const GH_BASE = "main";

const MEALS = ["早餐", "午餐", "晚餐"];
const CATEGORIES = ["荤菜", "素菜", "汤", "主食", "凉菜", "甜品", "饮料", "锅物", "小吃"];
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

function isLocalRequest(request) {
  const h = new URL(request.url).hostname;
  return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
}

const SESSION_COOKIE = "eat_session";
const SESSION_DAYS = 30;
const PBKDF2_ITERATIONS = 100000;
const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const USERNAME_RE = /^[\w一-龥]{2,20}$/u;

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

function bytesToHex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function randomHex(n) {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(n)));
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256Hex(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return bytesToHex(new Uint8Array(buf));
}

async function pbkdf2Hex(password, saltHex, iterations) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: hexToBytes(saltHex), iterations, hash: "SHA-256" },
    key,
    256,
  );
  return bytesToHex(new Uint8Array(bits));
}

async function makePasswordHash(password) {
  const salt = randomHex(16);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${salt}$${await pbkdf2Hex(password, salt, PBKDF2_ITERATIONS)}`;
}

async function verifyPassword(password, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number.parseInt(parts[1], 10) || PBKDF2_ITERATIONS;
  const got = await pbkdf2Hex(password, parts[2], iterations);
  return safeEqual(got, parts[3]);
}

function authSecret(env) {
  return env.AUTH_SECRET || env.FAMILY_PIN || "eat-default-secret";
}

async function aiCryptoKey(env) {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`eat-ai-key:${authSecret(env)}`));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function encryptAiKey(env, plain) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await aiCryptoKey(env);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain));
  return `${bytesToHex(iv)}.${bytesToHex(new Uint8Array(ct))}`;
}

async function decryptAiKey(env, enc) {
  try {
    const [ivHex, ctHex] = String(enc || "").split(".");
    if (!ivHex || !ctHex) return "";
    const key = await aiCryptoKey(env);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: hexToBytes(ivHex) }, key, hexToBytes(ctHex));
    return new TextDecoder().decode(plain);
  } catch {
    return "";
  }
}

async function createSession(env, userId) {
  const token = randomHex(32);
  const now = Date.now();
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?,?,?,?)")
    .bind(await sha256Hex(token), userId, now + SESSION_DAYS * 86400000, now)
    .run();
  return token;
}

function cookieHeader(value, maxAge) {
  return `${SESSION_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

async function getSessionUser(request, env) {
  const token = parseCookies(request.headers.get("cookie"))[SESSION_COOKIE];
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const row = await env.DB.prepare(
    "SELECT u.id, u.username, u.display_name, u.family_id, u.is_owner, u.is_site_owner, u.ai_key_enc FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
  )
    .bind(await sha256Hex(token), Date.now())
    .first();
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    name: row.display_name,
    familyId: row.family_id,
    isOwner: row.is_owner === 1,
    isSiteOwner: row.is_site_owner === 1,
    aiKeyEnc: row.ai_key_enc || "",
  };
}

function makeInviteCode() {
  let s = "";
  for (const b of crypto.getRandomValues(new Uint8Array(6))) s += INVITE_ALPHABET[b % INVITE_ALPHABET.length];
  return s;
}

async function genInviteCode(env) {
  for (let i = 0; i < 6; i++) {
    const code = makeInviteCode();
    const hit = await env.DB.prepare("SELECT id FROM families WHERE invite_code = ?").bind(code).first();
    if (!hit) return code;
  }
  return `${makeInviteCode()}${makeInviteCode()}`.slice(0, 8);
}

async function aiKeyHint(env, enc) {
  const key = await decryptAiKey(env, enc);
  if (!key) return "";
  return key.length > 8 ? `…${key.slice(-4)}` : "";
}

async function canUseSiteAi(env, user) {
  if (user.isSiteOwner) return true;
  if (user.familyId == null) return false;
  const owner = await env.DB.prepare("SELECT family_id FROM users WHERE is_site_owner = 1 ORDER BY id ASC LIMIT 1").first();
  return owner != null && owner.family_id != null && Number(owner.family_id) === Number(user.familyId);
}

async function sessionPayload(env, user) {
  await ensureSchema0003(env);
  let family = null;
  let tasteNote = "";
  let members = [];
  if (user.familyId != null) {
    const [f, m] = await env.DB.batch([
      env.DB.prepare("SELECT id, name, invite_code FROM families WHERE id = ?").bind(user.familyId),
      env.DB.prepare(
        "SELECT id, display_name, is_owner, is_site_owner, taste_note FROM users WHERE family_id = ? ORDER BY is_owner DESC, is_site_owner DESC, id ASC",
      ).bind(user.familyId),
    ]);
    const fr = f.results?.[0];
    if (fr) family = { id: fr.id, name: fr.name, inviteCode: fr.invite_code, isOwner: user.isOwner };
    members = (m.results ?? []).map((r) => ({
      id: r.id,
      name: r.display_name,
      isOwner: r.is_owner === 1,
      isSiteOwner: r.is_site_owner === 1,
      isMe: r.id === user.id,
      tasteNote: r.taste_note || "",
    }));
    tasteNote = members.find((m) => m.isMe)?.tasteNote || "";
  }
  if (user.familyId == null) {
    const own = await env.DB.prepare("SELECT taste_note FROM users WHERE id = ?").bind(user.id).first();
    tasteNote = own?.taste_note || "";
  }
  return {
    user: {
      id: user.id,
      username: user.username,
      name: user.name,
      isOwner: user.isOwner,
      isSiteOwner: user.isSiteOwner,
      siteAi: await canUseSiteAi(env, user),
      tasteNote,
      hasAiKey: Boolean(user.aiKeyEnc),
      aiKeyHint: user.aiKeyEnc ? await aiKeyHint(env, user.aiKeyEnc) : "",
    },
    family,
    members,
  };
}

async function readJsonBody(request) {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? body : null;
  } catch {
    return null;
  }
}

async function displayNameTaken(env, familyId, name, exceptUserId = 0) {
  if (familyId == null || !name) return false;
  const row = await env.DB.prepare(
    "SELECT id FROM users WHERE family_id = ? AND display_name = ? AND id != ? LIMIT 1",
  )
    .bind(familyId, name, exceptUserId)
    .first();
  return Boolean(row);
}

function duplicateNameMessage(name) {
  return `这个家里已经有「${name}」了，换个称呼分清是谁，比如「${name}2」。`;
}

async function handleRegister(request, env) {
  if (request.method !== "POST") return json({ error: "这个接口只收 POST。" }, 405);
  const body = await readJsonBody(request);
  if (!body) return json({ error: "提交内容不对。" }, 400);

  const username = typeof body.username === "string" ? body.username.trim() : "";
  if (!USERNAME_RE.test(username)) {
    return json({ error: "用户名要 2 到 20 位，用中文、字母、数字或下划线。" }, 400);
  }
  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < 6 || password.length > 100) {
    return json({ error: "密码至少 6 位。" }, 400);
  }
  const name = text(body.name, 12);
  if (!name) return json({ error: "写一下家里怎么称呼你，比如：佳哥。" }, 400);

  const taken = await env.DB.prepare("SELECT id FROM users WHERE username = ?").bind(username).first();
  if (taken) return json({ error: "这个用户名已经有人用了，换一个。" }, 409);

  const countRow = await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first();
  const first = (countRow?.n ?? 0) === 0;

  let familyId = null;
  let isOwner = 0;
  let isSiteOwner = 0;
  if (first) {
    const famName = text(body.familyName, 20) || `${name}的家`;
    const row = await env.DB.prepare("INSERT INTO families (name, invite_code, created_at) VALUES (?,?,?)")
      .bind(famName, await genInviteCode(env), Date.now())
      .run();
    familyId = row.meta.last_row_id;
    isOwner = 1;
    isSiteOwner = 1;
  } else if (body.familyMode === "create") {
    const famName = text(body.familyName, 20);
    if (!famName) return json({ error: "给新家庭起个名字。" }, 400);
    const row = await env.DB.prepare("INSERT INTO families (name, invite_code, created_at) VALUES (?,?,?)")
      .bind(famName, await genInviteCode(env), Date.now())
      .run();
    familyId = row.meta.last_row_id;
    isOwner = 1;
  } else if (body.familyMode === "join") {
    const code = text(body.inviteCode, 12).toUpperCase();
    if (!code) return json({ error: "填一下家庭码。" }, 400);
    const fam = await env.DB.prepare("SELECT id FROM families WHERE invite_code = ?").bind(code).first();
    if (!fam) return json({ error: "家庭码不对，检查一下再试。" }, 400);
    if (await displayNameTaken(env, fam.id, name)) {
      return json({ error: duplicateNameMessage(name) }, 409);
    }
    familyId = fam.id;
  } else {
    return json({ error: "选一下：创建新家庭，还是加入已有家庭。" }, 400);
  }

  const passwordHash = await makePasswordHash(password);
  let userId;
  try {
    const row = await env.DB.prepare(
      "INSERT INTO users (username, display_name, password_hash, family_id, is_owner, is_site_owner, ai_key_enc, created_at) VALUES (?,?,?,?,?,?,'',?)",
    )
      .bind(username, name, passwordHash, familyId, isOwner, isSiteOwner, Date.now())
      .run();
    userId = row.meta.last_row_id;
  } catch (e) {
    if (String(e?.message ?? e).includes("UNIQUE")) {
      return json({ error: "这个用户名已经有人用了，换一个。" }, 409);
    }
    throw e;
  }

  if (first && familyId != null) {
    await env.DB.batch([
      env.DB.prepare("UPDATE OR IGNORE dishes SET family_id = ? WHERE family_id = 0").bind(familyId),
      env.DB.prepare("UPDATE orders SET family_id = ? WHERE family_id = 0").bind(familyId),
    ]);
  }

  const token = await createSession(env, userId);
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "set-cookie": cookieHeader(token, SESSION_DAYS * 86400),
    },
  });
}

async function handleLogin(request, env) {
  if (request.method !== "POST") return json({ error: "这个接口只收 POST。" }, 405);
  const body = await readJsonBody(request);
  if (!body) return json({ error: "提交内容不对。" }, 400);
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const row = username
    ? await env.DB.prepare("SELECT id, password_hash FROM users WHERE username = ?").bind(username).first()
    : null;
  const ok = row ? await verifyPassword(password, row.password_hash) : false;
  if (!ok) {
    await new Promise((r) => setTimeout(r, 500));
    return json({ error: "用户名或密码不对。" }, 401);
  }
  const token = await createSession(env, row.id);
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "set-cookie": cookieHeader(token, SESSION_DAYS * 86400),
    },
  });
}

async function handleLogout(request, env) {
  const token = parseCookies(request.headers.get("cookie"))[SESSION_COOKIE];
  if (token && /^[0-9a-f]{64}$/.test(token)) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256Hex(token)).run();
  }
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "set-cookie": cookieHeader("", 0),
    },
  });
}

async function handleMe(request, env) {
  const user = await getSessionUser(request, env);
  if (!user) {
    const countRow = await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first();
    return json({ error: "先登录。", needsSetup: (countRow?.n ?? 0) === 0 }, 401);
  }
  return json(await sessionPayload(env, user));
}

function isStaticAsset(pathname) {
  return (
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/dishes/") ||
    /\.(?:js|mjs|css|html|jpg|jpeg|png|webp|svg|ico|txt|map)$/i.test(pathname)
  );
}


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
    minutes: intIn(args?.minutes, 0, 600, 0),
    spice: intIn(args?.spice, -1, 3, -1),
    image:
      typeof args?.image === "string"
        ? /^\/api\/img\/[0-9a-z/-]+$/.test(args.image)
          ? args.image
          : ""
        : undefined,
  };
}

async function resolveOwner(env, user, args) {
  if (args?.ownerId === null) return { id: null, name: "" };
  const oid = Number(args?.ownerId);
  if (Number.isInteger(oid) && oid > 0) {
    const m = await env.DB.prepare("SELECT id, display_name FROM users WHERE id = ? AND family_id = ?")
      .bind(oid, user.familyId)
      .first();
    if (m) return { id: m.id, name: m.display_name };
  }
  const ownerName = text(args?.owner, 12);
  if (ownerName) {
    const m = await env.DB.prepare(
      "SELECT id, display_name FROM users WHERE display_name = ? AND family_id = ? ORDER BY id LIMIT 1",
    )
      .bind(ownerName, user.familyId)
      .first();
    if (m) return { id: m.id, name: m.display_name };
    return { id: null, name: ownerName };
  }
  if (args?.owner === "") return { id: null, name: "" };
  return { id: user.id, name: user.name };
}


async function getState(env, _args, user) {
  const base = await sessionPayload(env, user);
  if (user.familyId == null) return { dishes: [], orders: [], wishes: [], wishHistory: [], ...base };

  const fid = user.familyId;
  const [d, o, i, c, w] = await env.DB.batch([
    env.DB.prepare(
      "SELECT d.*, EXISTS (SELECT 1 FROM dish_favorites df WHERE df.dish_id = d.id AND df.user_id = ?) AS my_favorite FROM dishes d WHERE d.family_id = ? ORDER BY my_favorite DESC, d.id ASC",
    ).bind(user.id, fid),
    env.DB.prepare("SELECT * FROM orders WHERE family_id = ? ORDER BY id DESC LIMIT 100").bind(fid),
    env.DB.prepare(
      "SELECT oi.* FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.family_id = ? ORDER BY oi.id ASC",
    ).bind(fid),
    env.DB.prepare(
      "SELECT ic.* FROM ingredient_checks ic JOIN orders o ON o.id = ic.order_id WHERE o.family_id = ?",
    ).bind(fid),
    env.DB.prepare("SELECT * FROM wishes WHERE family_id = ? ORDER BY id DESC").bind(fid),
  ]);
  const dishRows = d.results ?? [];
  const orderRows = o.results ?? [];
  const itemRows = i.results ?? [];
  const checkRows = c.results ?? [];
  const wishRows = w.results ?? [];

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
      owner: it.owner || dish?.owner || "",
      ownerId: it.owner_id ?? dish?.owner_id ?? null,
      cook: it.cook || "",
      cookId: it.cook_id ?? null,
      declined: it.declined === 1,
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
      ownerId: r.owner_id ?? null,
      favorite: r.my_favorite === 1,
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
    wishes: wishRows.filter((r) => !r.claimed_at).map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      note: r.note ?? "",
      createdBy: r.created_by ?? "",
      createdById: r.created_by_id ?? null,
      createdAt: new Date(r.created_at).toISOString(),
    })),
    wishHistory: wishRows.filter((r) => r.claimed_at).slice(0, 20).map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      createdBy: r.created_by ?? "",
      claimedBy: r.claimed_by ?? "",
      claimedAt: new Date(r.claimed_at).toISOString(),
    })),
    ...base,
  };
}

async function addDish(env, args, user) {
  const f = dishFields(args);
  const owner = await resolveOwner(env, user, args);
  const row = await env.DB.prepare(
    "INSERT INTO dishes (name, category, ingredients, steps, minutes, spice, owner, owner_id, favorite, image, created_at, family_id) SELECT ?,?,?,?,?,?,?,?,0,?,?,? WHERE NOT EXISTS (SELECT 1 FROM dishes WHERE family_id = ? AND name = ? AND owner_id IS ? AND owner IS ?)",
  )
    .bind(
      f.name,
      f.category,
      f.ingredients,
      f.steps,
      f.minutes,
      f.spice,
      owner.name,
      owner.id,
      f.image ?? "",
      Date.now(),
      user.familyId,
      user.familyId,
      f.name,
      owner.id,
      owner.name,
    )
    .run();
  if (Number(row.meta.changes ?? 0) === 0) throw new HttpError(409, `${owner.name || "未署名"}的菜谱里已经有「${f.name}」了。`);
  return { id: row.meta.last_row_id };
}

async function addDishes(env, args, user) {
  const list = Array.isArray(args?.dishes) ? args.dishes.slice(0, 30) : [];
  if (list.length === 0) throw new HttpError(400, "先写菜名。");
  const owner = await resolveOwner(env, user, args);
  const added = [];
  const skipped = [];
  const failed = [];
  const names = [];
  const seen = new Set();
  const stmts = [];
  const now = Date.now();
  for (const item of list) {
    let f;
    try {
      f = dishFields(item);
    } catch {
      failed.push(text(item?.name, 30) || "（没名字）");
      continue;
    }
    if (seen.has(f.name)) continue;
    seen.add(f.name);
    names.push(f.name);
    stmts.push(
      env.DB.prepare(
        "INSERT INTO dishes (name, category, ingredients, steps, minutes, spice, owner, owner_id, favorite, image, created_at, family_id) SELECT ?,?,?,?,?,?,?,?,0,?,?,? WHERE NOT EXISTS (SELECT 1 FROM dishes WHERE family_id = ? AND name = ? AND owner_id IS ? AND owner IS ?)",
      ).bind(
        f.name,
        f.category,
        f.ingredients,
        f.steps,
        f.minutes,
        f.spice,
        owner.name,
        owner.id,
        f.image ?? "",
        now,
        user.familyId,
        user.familyId,
        f.name,
        owner.id,
        owner.name,
      ),
    );
  }
  const results = stmts.length > 0 ? await env.DB.batch(stmts) : [];
  results.forEach((r, i) => {
    if (Number(r?.meta?.changes ?? 0) > 0) added.push(names[i]);
    else skipped.push(names[i]);
  });
  let linked = 0;
  const fromItems = Array.isArray(args?.fromOrderItems) ? args.fromOrderItems.slice(0, 60) : [];
  const linkStmts = [];
  for (const pair of fromItems) {
    const itemId = Number.isInteger(pair?.itemId) && pair.itemId > 0 ? pair.itemId : 0;
    const name = text(pair?.name, 30);
    if (!itemId || !names.includes(name)) continue;
    linkStmts.push(
      env.DB.prepare(
        "UPDATE order_items SET dish_id = (SELECT id FROM dishes WHERE family_id = ? AND name = ? AND owner_id IS ? AND owner IS ?), owner = ?, owner_id = ? WHERE id = ? AND order_id IN (SELECT id FROM orders WHERE family_id = ?) AND (dish_id IS NULL OR dish_id NOT IN (SELECT id FROM dishes WHERE family_id = ?)) AND EXISTS (SELECT 1 FROM dishes WHERE family_id = ? AND name = ? AND owner_id IS ? AND owner IS ?)",
      ).bind(user.familyId, name, owner.id, owner.name, owner.name, owner.id, itemId, user.familyId, user.familyId, user.familyId, name, owner.id, owner.name),
    );
  }
  if (linkStmts.length > 0) {
    const linkResults = await env.DB.batch(linkStmts);
    linked = linkResults.reduce((sum, r) => sum + Number(r?.meta?.changes ?? 0), 0);
  }
  return { added, skipped, failed, linked };
}

async function updateDish(env, args, user) {
  const id = intIn(args?.id, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!id) throw new HttpError(400, "找不到这道菜。");
  const f = dishFields(args);
  const exists = await env.DB.prepare("SELECT image FROM dishes WHERE id = ? AND family_id = ?")
    .bind(id, user.familyId)
    .first();
  if (!exists) throw new HttpError(404, "这道菜已经不在了。");
  const owner = await resolveOwner(env, user, args);
  const image = f.image === undefined ? exists.image || "" : f.image;
  const row = await env.DB.prepare(
    "UPDATE dishes SET name=?, category=?, ingredients=?, steps=?, minutes=?, spice=?, owner=?, owner_id=?, image=? WHERE id=? AND family_id=? AND NOT EXISTS (SELECT 1 FROM dishes WHERE family_id = ? AND name = ? AND owner_id IS ? AND owner IS ? AND id != ?)",
  )
    .bind(f.name, f.category, f.ingredients, f.steps, f.minutes, f.spice, owner.name, owner.id, image, id, user.familyId, user.familyId, f.name, owner.id, owner.name, id)
    .run();
  if (Number(row.meta.changes ?? 0) === 0) {
    const dup = await env.DB.prepare(
      "SELECT id FROM dishes WHERE family_id = ? AND name = ? AND owner_id IS ? AND owner IS ? AND id != ?",
    )
      .bind(user.familyId, f.name, owner.id, owner.name, id)
      .first();
    if (dup) throw new HttpError(409, `${owner.name || "未署名"}的菜谱里已经有「${f.name}」了。`);
    throw new HttpError(404, "这道菜已经不在了。");
  }
  return { ok: true };
}

async function deleteDish(env, args, user) {
  const id = intIn(args?.id, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!id) throw new HttpError(400, "找不到这道菜。");
  await env.DB.prepare("DELETE FROM dish_favorites WHERE dish_id = ? AND family_id = ?").bind(id, user.familyId).run();
  await env.DB.prepare("DELETE FROM dishes WHERE id = ? AND family_id = ?").bind(id, user.familyId).run();
  return { ok: true };
}

async function mergeDish(env, args, user) {
  const keepId = intIn(args?.keepId, 1, Number.MAX_SAFE_INTEGER, 0);
  const dropId = intIn(args?.dropId, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!keepId || !dropId || keepId === dropId) throw new HttpError(400, "找不到要合并的菜。");
  const rows = await env.DB.prepare(
    "SELECT id, name, ingredients, steps, minutes, spice, owner, owner_id, image FROM dishes WHERE family_id = ? AND id IN (?, ?)",
  ).bind(user.familyId, keepId, dropId).all();
  const keep = rows.results.find((r) => r.id === keepId);
  const drop = rows.results.find((r) => r.id === dropId);
  if (!keep || !drop) throw new HttpError(404, "这道菜已经不在了。");
  const sameOwner = (keep.owner_id != null && keep.owner_id === drop.owner_id) || (keep.owner !== "" && keep.owner === drop.owner) || (keep.owner === "" && drop.owner === "" && keep.owner_id == null && drop.owner_id == null);
  if (!sameOwner) throw new HttpError(409, "这两道菜不是同一个人的拿手菜，不能合并。");
  await env.DB.prepare(
    "UPDATE dishes SET ingredients = CASE WHEN ingredients = '' THEN ? ELSE ingredients END, steps = CASE WHEN steps = '' THEN ? ELSE steps END, minutes = CASE WHEN minutes <= 0 THEN ? ELSE minutes END, spice = CASE WHEN spice < 0 THEN ? ELSE spice END, image = CASE WHEN image = '' THEN ? ELSE image END WHERE id = ? AND family_id = ?",
  ).bind(drop.ingredients, drop.steps, drop.minutes, drop.spice, drop.image, keepId, user.familyId).run();
  await env.DB.prepare(
    "UPDATE order_items SET dish_id = ? WHERE dish_id = ? AND order_id IN (SELECT id FROM orders WHERE family_id = ?)",
  ).bind(keepId, dropId, user.familyId).run();
  await env.DB.prepare(
    "INSERT OR IGNORE INTO dish_favorites (family_id, user_id, dish_id, created_at) SELECT family_id, user_id, ?, created_at FROM dish_favorites WHERE dish_id = ? AND family_id = ?",
  ).bind(keepId, dropId, user.familyId).run();
  await env.DB.prepare("DELETE FROM dish_favorites WHERE dish_id = ? AND family_id = ?").bind(dropId, user.familyId).run();
  await env.DB.prepare("DELETE FROM dishes WHERE id = ? AND family_id = ?").bind(dropId, user.familyId).run();
  return { ok: true, keepId, name: keep.name };
}

async function toggleFavorite(env, args, user) {
  const id = intIn(args?.id, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!id) throw new HttpError(400, "找不到这道菜。");
  const dish = await env.DB.prepare("SELECT id FROM dishes WHERE id = ? AND family_id = ?")
    .bind(id, user.familyId)
    .first();
  if (!dish) throw new HttpError(404, "这道菜已经不在了。");
  if (args?.favorite) {
    await env.DB.prepare(
      "INSERT OR IGNORE INTO dish_favorites (family_id, user_id, dish_id, created_at) VALUES (?, ?, ?, ?)",
    )
      .bind(user.familyId, user.id, id, Date.now())
      .run();
  } else {
    await env.DB.prepare("DELETE FROM dish_favorites WHERE user_id = ? AND dish_id = ?")
      .bind(user.id, id)
      .run();
  }
  return { ok: true };
}

async function placeOrder(env, args, user) {
  const mealDate = text(args?.mealDate, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(mealDate)) throw new HttpError(400, "日期不对。");
  const meal = MEALS.includes(args?.meal) ? args.meal : "晚餐";
  const orderedBy = user.name;
  const note = text(args?.note, 200);
  const rawItems = Array.isArray(args?.items) ? args.items.slice(0, 20) : [];
  if (rawItems.length === 0) throw new HttpError(400, "至少点一道菜。");

  const resolved = [];
  for (const it of rawItems) {
    const dishId = Number.isInteger(it?.dishId) ? it.dishId : 0;
    if (!dishId) throw new HttpError(400, "点菜只能点家里菜谱里的拿手菜。");
    const drow = await env.DB.prepare(
      "SELECT d.id, d.name, d.owner, d.owner_id, (ou.id IS NOT NULL) AS owner_home FROM dishes d LEFT JOIN users ou ON ou.id = d.owner_id AND ou.family_id = d.family_id WHERE d.id = ? AND d.family_id = ?",
    )
      .bind(dishId, user.familyId)
      .first();
    if (!drow) {
      throw new HttpError(404, `「${text(it?.dishName, 30) || "这道菜"}」已经不在家里菜谱里了，回点菜页重新选。`);
    }
    resolved.push({
      dishId: drow.id,
      dishName: drow.name,
      owner: drow.owner || "",
      ownerId: drow.owner_id ?? null,
      qty: intIn(it?.qty, 1, 9, 1),
      note: text(it?.note, 60),
      declined: drow.owner_id != null && !drow.owner_home ? 1 : 0,
    });
  }
  if (resolved.length === 0) throw new HttpError(400, "至少点一道菜。");

  const order = await env.DB.prepare(
    "INSERT INTO orders (meal_date, meal, ordered_by, ordered_by_id, note, status, rating, created_at, family_id) VALUES (?,?,?,?,?,'待做',0,?,?)",
  )
    .bind(mealDate, meal, orderedBy, user.id, note, Date.now(), user.familyId)
    .run();
  const orderId = order.meta.last_row_id;
  await env.DB.batch(
    resolved.map((it) =>
      env.DB.prepare(
        "INSERT INTO order_items (order_id, dish_id, dish_name, qty, note, done, owner, owner_id, declined) VALUES (?,?,?,?,?,0,?,?,?)",
      ).bind(orderId, it.dishId, it.dishName, it.qty, it.note, it.owner, it.ownerId, it.declined),
    ),
  );
  return { id: orderId };
}

async function addWish(env, args, user) {
  const name = text(args?.name, 30);
  if (!name) throw new HttpError(400, "先写个菜名。");
  const category = CATEGORIES.includes(args?.category) ? args.category : "荤菜";
  const row = await env.DB.prepare(
    "INSERT INTO wishes (family_id, name, category, note, created_by, created_by_id, created_at) SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM wishes WHERE family_id = ? AND name = ? AND claimed_at IS NULL)",
  )
    .bind(user.familyId, name, category, text(args?.note, 60), user.name, user.id, Date.now(), user.familyId, name)
    .run();
  if (Number(row.meta.changes ?? 0) > 0) return { id: row.meta.last_row_id, existed: false };
  const existing = await env.DB.prepare("SELECT id FROM wishes WHERE family_id = ? AND name = ? AND claimed_at IS NULL ORDER BY id ASC")
    .bind(user.familyId, name)
    .first();
  return { id: existing.id, existed: true };
}

async function deleteWish(env, args, user) {
  const id = intIn(args?.id, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!id) throw new HttpError(400, "找不到这个愿望。");
  const row = await env.DB.prepare("SELECT id FROM wishes WHERE id = ? AND family_id = ?")
    .bind(id, user.familyId)
    .first();
  if (!row) throw new HttpError(404, "这个愿望已经不在了。");
  await env.DB.prepare("DELETE FROM wishes WHERE id = ? AND family_id = ?").bind(id, user.familyId).run();
  return { ok: true };
}

async function claimWish(env, args, user) {
  const id = intIn(args?.id, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!id) throw new HttpError(400, "找不到这个愿望。");
  const wish = await env.DB.prepare("SELECT id, name, category FROM wishes WHERE id = ? AND family_id = ? AND claimed_at IS NULL")
    .bind(id, user.familyId)
    .first();
  if (!wish) throw new HttpError(404, "这个愿望已经不在了。");
  const row = await env.DB.prepare(
    "INSERT INTO dishes (name, category, ingredients, steps, minutes, spice, owner, owner_id, favorite, image, created_at, family_id) SELECT ?,?,?,?,?,?,?,?,0,?,?,? WHERE NOT EXISTS (SELECT 1 FROM dishes WHERE family_id = ? AND name = ? AND owner_id IS ? AND owner IS ?)",
  )
    .bind(
      wish.name,
      CATEGORIES.includes(wish.category) ? wish.category : "荤菜",
      "",
      "",
      0,
      -1,
      user.name,
      user.id,
      "",
      Date.now(),
      user.familyId,
      user.familyId,
      wish.name,
      user.id,
      user.name,
    )
    .run();
  const existed = Number(row.meta.changes ?? 0) === 0;
  const dish = await env.DB.prepare(
    "SELECT id FROM dishes WHERE family_id = ? AND name = ? AND owner_id IS ? AND owner IS ? ORDER BY id ASC",
  )
    .bind(user.familyId, wish.name, user.id, user.name)
    .first();
  const dishId = dish.id;
  await env.DB.prepare("UPDATE wishes SET claimed_by = ?, claimed_by_id = ?, claimed_at = ? WHERE id = ? AND family_id = ?").bind(user.name, user.id, Date.now(), id, user.familyId).run();
  return { dishId, name: wish.name, existed };
}

async function claimItem(env, args, user) {
  const itemId = intIn(args?.itemId, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!itemId) throw new HttpError(400, "找不到这道菜。");
  const item = await env.DB.prepare(
    "SELECT oi.id, oi.order_id, o.status FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.id = ? AND o.family_id = ?",
  )
    .bind(itemId, user.familyId)
    .first();
  if (!item) throw new HttpError(404, "这道菜已经不在这单里了。");
  if (item.status === "开饭了" || item.status === "已取消") throw new HttpError(400, "这单已经结束了。");
  await env.DB.prepare("UPDATE order_items SET cook = ?, cook_id = ?, declined = 0 WHERE id = ?")
    .bind(user.name, user.id, itemId)
    .run();
  if (item.status === "待做") {
    await env.DB.prepare("UPDATE orders SET status = '做着呢' WHERE id = ? AND family_id = ?")
      .bind(item.order_id, user.familyId)
      .run();
  }
  return { ok: true };
}

async function declineItem(env, args, user) {
  const itemId = intIn(args?.itemId, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!itemId) throw new HttpError(400, "找不到这道菜。");
  const item = await env.DB.prepare(
    "SELECT oi.id, oi.owner_id, oi.cook_id, o.status FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.id = ? AND o.family_id = ?",
  )
    .bind(itemId, user.familyId)
    .first();
  if (!item) throw new HttpError(404, "这道菜已经不在这单里了。");
  if (item.status === "开饭了" || item.status === "已取消") throw new HttpError(400, "这单已经结束了。");
  const ownerId = item.owner_id == null ? null : Number(item.owner_id);
  const cookId = item.cook_id == null ? null : Number(item.cook_id);
  if (ownerId !== user.id && cookId !== user.id) {
    throw new HttpError(403, "只有这道菜的主人或接单的人能说这顿做不了。");
  }
  await env.DB.prepare("UPDATE order_items SET declined = 1, cook = '', cook_id = NULL WHERE id = ?")
    .bind(itemId)
    .run();
  return { ok: true };
}

async function setOrderStatus(env, args, user) {
  const id = intIn(args?.id, 1, Number.MAX_SAFE_INTEGER, 0);
  const status = STATUSES.includes(args?.status) ? args.status : "";
  if (!id || !status) throw new HttpError(400, "这单状态不对。");
  await env.DB.prepare("UPDATE orders SET status = ?, finished_at = ? WHERE id = ? AND family_id = ?")
    .bind(status, status === "开饭了" ? Date.now() : null, id, user.familyId)
    .run();
  return { ok: true };
}

async function toggleItemDone(env, args, user) {
  const itemId = intIn(args?.itemId, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!itemId) throw new HttpError(400, "找不到这道菜。");
  await env.DB.prepare(
    "UPDATE order_items SET done = ? WHERE id = ? AND order_id IN (SELECT id FROM orders WHERE family_id = ?)",
  )
    .bind(args?.done ? 1 : 0, itemId, user.familyId)
    .run();
  return { ok: true };
}

async function rateOrder(env, args, user) {
  const id = intIn(args?.id, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!id) throw new HttpError(400, "找不到这单。");
  await env.DB.prepare("UPDATE orders SET rating = ? WHERE id = ? AND family_id = ?")
    .bind(intIn(args?.rating, 0, 5, 0), id, user.familyId)
    .run();
  return { ok: true };
}

async function deleteOrder(env, args, user) {
  const id = intIn(args?.id, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!id) throw new HttpError(400, "找不到这单。");
  const row = await env.DB.prepare("SELECT id FROM orders WHERE id = ? AND family_id = ?")
    .bind(id, user.familyId)
    .first();
  if (!row) throw new HttpError(404, "找不到这单。");
  await env.DB.batch([
    env.DB.prepare("DELETE FROM order_items WHERE order_id = ?").bind(id),
    env.DB.prepare("DELETE FROM ingredient_checks WHERE order_id = ?").bind(id),
    env.DB.prepare("DELETE FROM orders WHERE id = ?").bind(id),
  ]);
  return { ok: true };
}

async function toggleIngredient(env, args, user) {
  const orderId = intIn(args?.orderId, 1, Number.MAX_SAFE_INTEGER, 0);
  const ingredient = text(args?.ingredient, 40);
  if (!orderId || !ingredient) throw new HttpError(400, "食材不对。");
  const order = await env.DB.prepare("SELECT id FROM orders WHERE id = ? AND family_id = ?")
    .bind(orderId, user.familyId)
    .first();
  if (!order) throw new HttpError(404, "找不到这单。");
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

async function updateMe(env, args, user) {
  const name = text(args?.name, 12);
  if (!name) throw new HttpError(400, "名字不能为空。");
  if (await displayNameTaken(env, user.familyId, name, user.id)) {
    throw new HttpError(409, duplicateNameMessage(name));
  }
  const batch = [env.DB.prepare("UPDATE users SET display_name = ? WHERE id = ?").bind(name, user.id)];
  if (typeof args?.tasteNote === "string") {
    batch.push(env.DB.prepare("UPDATE users SET taste_note = ? WHERE id = ?").bind(text(args.tasteNote, 60), user.id));
  }
  if (user.familyId != null) {
    batch.push(
      env.DB.prepare("UPDATE dishes SET owner = ? WHERE family_id = ? AND owner_id = ?").bind(
        name,
        user.familyId,
        user.id,
      ),
      env.DB.prepare("UPDATE orders SET ordered_by = ? WHERE family_id = ? AND ordered_by_id = ?").bind(
        name,
        user.familyId,
        user.id,
      ),
      env.DB.prepare("UPDATE order_items SET owner = ? WHERE owner_id = ?").bind(name, user.id),
      env.DB.prepare("UPDATE order_items SET cook = ? WHERE cook_id = ?").bind(name, user.id),
      env.DB.prepare("UPDATE wishes SET created_by = ? WHERE created_by_id = ?").bind(name, user.id),
    );
  }
  await env.DB.batch(batch);
  return { ok: true };
}

async function setAiKey(env, args, user) {
  const key = typeof args?.key === "string" ? args.key.trim() : "";
  if (key === "") {
    await env.DB.prepare("UPDATE users SET ai_key_enc = '' WHERE id = ?").bind(user.id).run();
    return { ok: true, hasAiKey: false, aiKeyHint: "" };
  }
  if (key.length < 8 || key.length > 200 || /\s/.test(key)) {
    throw new HttpError(400, "这个 Key 看着不对，检查一下有没有复制完整。");
  }
  const enc = await encryptAiKey(env, key);
  await env.DB.prepare("UPDATE users SET ai_key_enc = ? WHERE id = ?").bind(enc, user.id).run();
  return { ok: true, hasAiKey: true, aiKeyHint: await aiKeyHint(env, enc) };
}

async function createFamily(env, args, user) {
  if (user.familyId != null) throw new HttpError(400, "你已经在家庭里了。");
  const famName = text(args?.name, 20);
  if (!famName) throw new HttpError(400, "给家庭起个名字。");
  const row = await env.DB.prepare("INSERT INTO families (name, invite_code, created_at) VALUES (?,?,?)")
    .bind(famName, await genInviteCode(env), Date.now())
    .run();
  await env.DB.prepare("UPDATE users SET family_id = ?, is_owner = 1 WHERE id = ?")
    .bind(row.meta.last_row_id, user.id)
    .run();
  return { ok: true };
}

async function joinFamily(env, args, user) {
  if (user.familyId != null) throw new HttpError(400, "你已经在家庭里了。");
  const code = text(args?.code, 12).toUpperCase();
  if (!code) throw new HttpError(400, "填一下家庭码。");
  const fam = await env.DB.prepare("SELECT id FROM families WHERE invite_code = ?").bind(code).first();
  if (!fam) throw new HttpError(400, "家庭码不对，检查一下再试。");
  if (await displayNameTaken(env, fam.id, user.name, user.id)) {
    throw new HttpError(409, `${duplicateNameMessage(user.name)}先在「我的」里改好名字，再加入。`);
  }
  await env.DB.prepare("UPDATE users SET family_id = ?, is_owner = 0 WHERE id = ?").bind(fam.id, user.id).run();
  return { ok: true };
}

function releasePendingItems(env, familyId, memberId) {
  return env.DB.prepare(
    "UPDATE order_items SET declined = 1, cook = '', cook_id = NULL WHERE order_id IN (SELECT id FROM orders WHERE family_id = ? AND status IN ('待做', '做着呢')) AND ((owner_id = ? AND cook_id IS NULL) OR cook_id = ?)",
  ).bind(familyId, memberId, memberId);
}

async function leaveFamily(env, _args, user) {
  if (user.familyId == null) throw new HttpError(400, "你还没在家庭里。");
  if (user.isOwner) throw new HttpError(400, "家庭主不能退出自己的家庭。");
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET family_id = NULL, is_owner = 0 WHERE id = ?").bind(user.id),
    releasePendingItems(env, user.familyId, user.id),
  ]);
  return { ok: true };
}

async function removeMember(env, args, user) {
  if (!user.isOwner) throw new HttpError(403, "只有家庭主能移出成员。");
  const memberId = intIn(args?.memberId, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!memberId || memberId === user.id) throw new HttpError(400, "不能移出自己。");
  const target = await env.DB.prepare("SELECT id FROM users WHERE id = ? AND family_id = ?")
    .bind(memberId, user.familyId)
    .first();
  if (!target) throw new HttpError(404, "家庭里没有这个人。");
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET family_id = NULL, is_owner = 0 WHERE id = ?").bind(memberId),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(memberId),
    releasePendingItems(env, user.familyId, memberId),
  ]);
  return { ok: true };
}

async function regenerateInvite(env, _args, user) {
  if (!user.isOwner) throw new HttpError(403, "只有家庭主能换家庭码。");
  const code = await genInviteCode(env);
  await env.DB.prepare("UPDATE families SET invite_code = ? WHERE id = ?").bind(code, user.familyId).run();
  return { ok: true, inviteCode: code };
}

const ACTIONS = {
  getState,
  addDish,
  addDishes,
  updateDish,
  deleteDish,
  mergeDish,
  toggleFavorite,
  placeOrder,
  addWish,
  deleteWish,
  claimWish,
  claimItem,
  declineItem,
  setOrderStatus,
  toggleItemDone,
  rateOrder,
  deleteOrder,
  toggleIngredient,
  updateMe,
  setAiKey,
  createFamily,
  joinFamily,
  leaveFamily,
  removeMember,
  regenerateInvite,
};

let schema0003Ready = false;
let dishesUniqueReady = false;
let dishesUniqueRetryAt = 0;

async function ensureDishesUniqueIndex(env) {
  if (dishesUniqueReady || Date.now() < dishesUniqueRetryAt) return;
  try {
    const have = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_dishes_unique'",
    ).first();
    if (have) {
      dishesUniqueReady = true;
      return;
    }
    const dup = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM (SELECT 1 FROM dishes GROUP BY family_id, name, IFNULL(owner_id, -1), owner HAVING COUNT(*) > 1)",
    ).first();
    const dupGroups = Number(dup?.n ?? 0);
    if (dupGroups > 0) {
      dishesUniqueRetryAt = Date.now() + 60000;
      console.warn("dishes unique index skipped, duplicate groups:", dupGroups);
      return;
    }
    await env.DB.prepare(
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_dishes_unique ON dishes (family_id, name, IFNULL(owner_id, -1), owner)",
    ).run();
    dishesUniqueReady = true;
  } catch (e) {
    dishesUniqueRetryAt = Date.now() + 60000;
    console.error("ensureDishesUniqueIndex failed", e);
  }
}

async function ensureSchema0003(env) {
  if (schema0003Ready) {
    await ensureDishesUniqueIndex(env);
    return;
  }
  try {
    const cols = await env.DB.prepare("PRAGMA table_info(order_items)").all();
    const have = new Set((cols.results ?? []).map((r) => r.name));
    const wanted = [
      ["owner", "TEXT NOT NULL DEFAULT ''"],
      ["owner_id", "INTEGER"],
      ["cook", "TEXT NOT NULL DEFAULT ''"],
      ["cook_id", "INTEGER"],
      ["declined", "INTEGER NOT NULL DEFAULT 0"],
    ];
    for (const [name, def] of wanted) {
      if (!have.has(name)) {
        await env.DB.prepare(`ALTER TABLE order_items ADD COLUMN ${name} ${def}`).run();
      }
    }
    await env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS wishes (id INTEGER PRIMARY KEY AUTOINCREMENT, family_id INTEGER NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT '荤菜', note TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL DEFAULT '', created_by_id INTEGER, created_at INTEGER NOT NULL)",
    ).run();
    await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_wishes_family ON wishes (family_id)").run();
    const wishCols = await env.DB.prepare("PRAGMA table_info(wishes)").all();
    const wishHave = new Set((wishCols.results ?? []).map((r) => r.name));
    const wishWanted = [
      ["claimed_by", "TEXT NOT NULL DEFAULT ''"],
      ["claimed_by_id", "INTEGER"],
      ["claimed_at", "INTEGER"],
    ];
    for (const [name, def] of wishWanted) {
      if (!wishHave.has(name)) {
        await env.DB.prepare(`ALTER TABLE wishes ADD COLUMN ${name} ${def}`).run();
      }
    }
    const favTable = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'dish_favorites'",
    ).first();
    if (!favTable) {
      await env.DB.prepare(
        "CREATE TABLE dish_favorites (family_id INTEGER NOT NULL, user_id INTEGER NOT NULL, dish_id INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, dish_id))",
      ).run();
      await env.DB.prepare("CREATE INDEX idx_dish_favorites_family ON dish_favorites (family_id)").run();
      await env.DB.prepare(
        "INSERT OR IGNORE INTO dish_favorites (family_id, user_id, dish_id, created_at) SELECT d.family_id, u.id, d.id, ? FROM dishes d JOIN users u ON u.family_id = d.family_id WHERE d.favorite = 1",
      )
        .bind(Date.now())
        .run();
    }
    const userCols = await env.DB.prepare("PRAGMA table_info(users)").all();
    if (!(userCols.results ?? []).some((r) => r.name === "taste_note")) {
      await env.DB.prepare("ALTER TABLE users ADD COLUMN taste_note TEXT NOT NULL DEFAULT ''").run();
    }
    schema0003Ready = true;
  } catch (e) {
    console.error("ensureSchema0003 failed", e);
  }
  await ensureDishesUniqueIndex(env);
}

const FAMILY_FREE_ACTIONS = new Set(["getState", "createFamily", "joinFamily", "updateMe", "setAiKey"]);

async function handleActions(request, env, user) {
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
  if (!FAMILY_FREE_ACTIONS.has(action) && user.familyId == null) {
    return json({ error: "先创建或加入一个家庭。" }, 400);
  }
  try {
    await ensureSchema0003(env);
    return json(await fn(env, payload?.args ?? {}, user));
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error("action failed", action, e);
    return json({ error: "服务器出错了，再试一次。" }, 500);
  }
}


async function handleUpload(request, env, user) {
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
  await env.IMAGES.put(key, await file.arrayBuffer(), {
    metadata: { contentType: type, familyId: user.familyId ?? 0 },
  });
  return json({ url: `/api/img/${key}` });
}

async function handleImage(request, env, url, user) {
  const key = url.pathname.slice("/api/img/".length);
  if (!/^dish\/[0-9a-z-]+$/.test(key)) return new Response("not found", { status: 404 });
  const got = await env.IMAGES.getWithMetadata(key, "arrayBuffer");
  if (!got.value) return new Response("not found", { status: 404 });
  const fam = Number(got.metadata?.familyId ?? 0);
  if (fam && fam !== (user.familyId ?? 0)) return new Response("not found", { status: 404 });
  if (!fam) {
    const referenced =
      user.familyId != null
        ? await env.DB.prepare("SELECT id FROM dishes WHERE family_id = ? AND image = ?")
            .bind(user.familyId, url.pathname)
            .first()
        : null;
    if (!referenced) return new Response("not found", { status: 404 });
  }
  return new Response(got.value, {
    headers: {
      "content-type": got.metadata?.contentType ?? "image/webp",
      "cache-control": "private, max-age=31536000, immutable",
    },
  });
}


function cnTodayParts() {
  const t = new Date(Date.now() + 8 * 3600 * 1000);
  const y = t.getUTCFullYear();
  const mo = String(t.getUTCMonth() + 1).padStart(2, "0");
  const d = String(t.getUTCDate()).padStart(2, "0");
  const wd = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"][t.getUTCDay()];
  return { date: `${y}-${mo}-${d}`, wd, hour: t.getUTCHours(), minute: t.getUTCMinutes() };
}

function aiAgentSystem(ctx) {
  return `你是「家庭点餐」小站的全能 AI 助手。用户可以跟你聊天，也可以让你直接操作这个家庭点餐小站里的事：加菜谱、改菜谱、删菜、给菜找图、点菜下单、加想吃清单、认领想吃菜、回应待做、买菜勾选、收藏、打分等等，网站上能做的事都可以让你来做。
你每次回复只输出一个 JSON 对象，不要 markdown、不要代码块、不要多余文字：
{
  "reply": "给用户看的一两句中文，像家里人说话一样；回答问题时把该说的话说清楚",
  "actions": [ { "action": "动作名", "args": { ... } } ]
}
不需要操作时 actions 写 []。actions 会由系统立刻执行，执行结果会再交给你，你只需要在 reply 里告诉用户结果。
【当前家庭数据】
${ctx}
【可用动作】
- addDish 加一道拿手菜。args: {"name":"菜名","category":"荤菜|素菜|汤|主食|凉菜|甜品|饮料|锅物|小吃","ingredients":"食材和用量，用「、」隔开","steps":"做法，一行一步，用换行分隔，3-6步，具体到火候和时间","minutes":整数分钟,"spice":0不辣 1微辣 2中辣 3很辣,"owner":"可选，做菜的人名或「未署名」，不写默认就是当前用户","imageQuery":"可选，给这道菜搜配图用的简短关键词"}
- addDishes 一次加多道。args: {"dishes":[同 addDish 的菜对象],"owner":"可选"}
- updateDish 改一道已有的菜（改做法、改辣度、改用时、改名、换主人都算）。args 必须带上这道菜改完后的完整字段：{"id":菜品编号,"name":菜名,"category":分类,"ingredients":食材,"steps":做法,"minutes":分钟,"spice":辣度,"owner":"可选"}。没提到的字段从上面数据里照抄。
- deleteDish 删一道菜。args: {"id":菜品编号}
- setDishImage 给某道菜搜一张图贴上。args: {"id":菜品编号,"query":"可选，搜索关键词"}
- fillDishImages 给没图的菜自动配图。args: {"limit":最多几道，默认3}
- toggleFavorite 收藏或取消收藏。args: {"id":菜品编号,"favorite":true或false}
- placeOrder 下单点菜。args: {"mealDate":"YYYY-MM-DD","meal":"早餐|午餐|晚餐","items":[{"dishId":菜品编号,"qty":份数,"note":"可选"}],"note":"可选整单备注"}。只能点上面「家庭拿手菜」里列出的菜；用户想吃但菜谱里没有的，改用 addWish 或说明。
- addWish 加进想吃清单。args: {"name":"菜名","category":"可选","note":"可选备注"}
- claimWish 会做这道想吃菜（收进自己的拿手菜）。args: {"id":想吃清单编号}
- deleteWish 删掉一条想吃。args: {"id":想吃编号}
- claimItem 待做页某道菜「我来做」。args: {"itemId":点单明细编号}
- declineItem 待做页某道菜「这顿做不了」。args: {"itemId":点单明细编号}
- toggleItemDone 标记某道菜做好没有。args: {"itemId":点单明细编号,"done":true或false}
- setOrderStatus 改整单状态。args: {"id":订单编号,"status":"待做|做着呢|开饭了|已取消"}
- rateOrder 给一单打分。args: {"id":订单编号,"rating":0到5}
- deleteOrder 删掉一单。args: {"id":订单编号}
- toggleIngredient 买菜清单勾选。args: {"orderId":订单编号,"ingredient":"食材名","checked":true或false}
- updateMe 改自己的忌口或口味备注。args: {"tasteNote":"..."}
【规矩】
1. 做菜谱要完整：用户让你写或教做法时，给全食材用量和 3-6 步做法；用户只报菜名没提做法时可以只存菜名和分类，不要瞎编做法。
2. 只能引用上面数据里真实存在的编号（菜品、订单、明细、想吃清单的编号照抄）；找不到对应项或名字有歧义时，在 reply 里问清楚，不要编造编号。
3. 点菜：用户说「今晚吃 XX」时，家里拿手菜有这道就用 placeOrder（mealDate 用今天，meal 没说就按当前时间：10 点前早餐、15 点前午餐、否则晚餐）；同名有多道时挑主人跟用户指的人相符的那道或问一句；家里没人会做就说明并建议 addWish。
4. 「我还会做 XX / 我拿手菜还有 XX」：菜谱里没有就用 addDish；已有同名同主人就不要重复加，reply 说已经有。
5. 「想吃 XX」：家里没人会做就用 addWish；已经有人会做就提示可以直接 placeOrder，不要重复 addWish。
6. 一次最多 8 个动作。不要输出 markdown，不要输出 JSON 以外的任何字符。
7. 用户发图片或只是提问：照着回答；需要时也可以顺便给 addDish 或 updateDish 动作。`;
}

function aiReminder() {
  const t = new Date(Date.now() + 8 * 3600 * 1000);
  const y = t.getUTCFullYear();
  const mo = String(t.getUTCMonth() + 1).padStart(2, "0");
  const d = String(t.getUTCDate()).padStart(2, "0");
  const wd = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"][t.getUTCDay()];
  return `${y}-${mo}-${d},${wd},,App,中文`;
}

const AI_IMAGE_RE = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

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

function buildAiMessages(system, history, withReminder) {
  const prepared = [];
  for (const m of history) {
    if (m?.role === "assistant") {
      const c = typeof m.content === "string" ? m.content.trim().slice(0, 12000) : "";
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
  const out = [{ role: "system", content: system }];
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

async function resolveAiKey(request, env, user) {
  if (await canUseSiteAi(env, user)) {
    const key = env.DEEPSEEK_API_KEY || env.DEEPSEEK_APIKEY || "";
    if (!key) {
      return {
        error: json(
          {
            error: isLocalRequest(request)
              ? "本地开发服务读不到 Cloudflare 上的 AI 密钥：在项目根目录建一个 .dev.vars 文件，写一行 DEEPSEEK_APIKEY=你的Key（这个文件不进 Git），重启 wrangler dev 就好；线上站点不受影响。"
              : "AI 助手还没配好：请在 Cloudflare 的 eat Worker 设置里加一个密钥 DEEPSEEK_API_KEY（或 DEEPSEEK_APIKEY，值是 DeepSeek 的 API Key），配好就能直接跟 AI 对话办事。",
          },
          503,
        ),
      };
    }
    return { key };
  }
  const key = user.aiKeyEnc ? await decryptAiKey(env, user.aiKeyEnc) : "";
  if (!key) {
    return {
      error: json(
        {
          error:
            "AI 助手用的是站长家部署的 DeepSeek 额度，只给站长家的成员用。想用 AI，请填你自己的 DeepSeek API Key（用你自己的额度）；不填就不用 AI，其他功能照常用。",
          code: "need_ai_key",
        },
        403,
      ),
    };
  }
  return { key };
}

function parseAiJson(textValue) {
  if (typeof textValue !== "string") return null;
  const cleaned = textValue.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const tryParse = (s) => {
    try {
      const v = JSON.parse(s);
      return v && typeof v === "object" && !Array.isArray(v) ? v : null;
    } catch {
      return null;
    }
  };
  let j = tryParse(cleaned);
  if (!j) {
    const a = cleaned.indexOf("{");
    const b = cleaned.lastIndexOf("}");
    if (a >= 0 && b > a) j = tryParse(cleaned.slice(a, b + 1));
  }
  return j;
}

function fetchWithTimeout(url, options, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { ...options, signal: ctrl.signal }).finally(() => clearTimeout(timer));
}

async function searchImageCandidate(query) {
  const q = String(query || "").trim().slice(0, 60);
  if (!q) return "";
  const headers = { accept: "application/json", "user-agent": "eat-family-app/1.0 (dish image search)" };
  const fromOpenverse = async () => {
    const res = await fetchWithTimeout(
      `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=5`,
      { headers },
      8000,
    );
    if (!res.ok) return "";
    const data = await res.json().catch(() => null);
    for (const item of Array.isArray(data?.results) ? data.results.slice(0, 5) : []) {
      const url = typeof item?.thumbnail === "string" && item.thumbnail ? item.thumbnail : item?.url;
      if (typeof url === "string" && /^https:\/\//.test(url)) return url;
    }
    return "";
  };
  const fromWikimedia = async () => {
    const params = new URLSearchParams({
      action: "query",
      generator: "search",
      gsrsearch: `${q} filetype:bitmap`,
      gsrnamespace: "6",
      gsrlimit: "5",
      prop: "imageinfo",
      iiprop: "url|mime",
      iiurlwidth: "800",
      format: "json",
      origin: "*",
    });
    const res = await fetchWithTimeout(
      `https://commons.wikimedia.org/w/api.php?${params.toString()}`,
      { headers },
      8000,
    );
    if (!res.ok) return "";
    const data = await res.json().catch(() => null);
    for (const page of Object.values(data?.query?.pages ?? {})) {
      const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
      if (info && typeof info.thumburl === "string" && /^image\//.test(String(info.mime || ""))) return info.thumburl;
    }
    return "";
  };
  const pick = (p) =>
    p
      .catch(() => "")
      .then((url) => {
        if (!url) throw new Error("empty");
        return url;
      });
  try {
    return await Promise.any([pick(fromOpenverse()), pick(fromWikimedia())]);
  } catch {
    return "";
  }
}
async function storeImageFromUrl(env, url, familyId) {
  if (!env.IMAGES || !url) return "";
  try {
    const res = await fetchWithTimeout(
      url,
      { headers: { accept: "image/*", "user-agent": "eat-family-app/1.0 (dish image search)" } },
      12000,
    );
    if (!res.ok) return "";
    const type = String(res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!type.startsWith("image/")) return "";
    const buf = await res.arrayBuffer();
    if (!buf || buf.byteLength < 2000 || buf.byteLength > 6 * 1024 * 1024) return "";
    const key = `dish/img-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
    await env.IMAGES.put(key, buf, { metadata: { contentType: type, familyId: familyId ?? 0 } });
    return `/api/img/${key}`;
  } catch {
    return "";
  }
}
async function findDishImage(env, query, familyId) {
  const candidate = await searchImageCandidate(query);
  if (!candidate) return "";
  return storeImageFromUrl(env, candidate, familyId);
}

async function setDishImageRecord(env, dishId, familyId, image) {
  await env.DB.prepare("UPDATE dishes SET image = ? WHERE id = ? AND family_id = ?").bind(image, dishId, familyId).run();
}

async function autoDishImage(env, dishId, familyId, query) {
  const dish = await env.DB.prepare("SELECT id, name, image FROM dishes WHERE id = ? AND family_id = ?")
    .bind(dishId, familyId)
    .first();
  if (!dish || (dish.image || "").trim() !== "") return "";
  const image = await findDishImage(env, query || dish.name, familyId);
  if (!image) return "";
  await setDishImageRecord(env, dish.id, familyId, image);
  return image;
}

async function aiSetDishImage(env, args, user) {
  const id = intIn(args?.id ?? args?.dishId, 1, Number.MAX_SAFE_INTEGER, 0);
  if (!id) throw new HttpError(400, "没说要给哪道菜配图。");
  const dish = await env.DB.prepare("SELECT id, name, image FROM dishes WHERE id = ? AND family_id = ?")
    .bind(id, user.familyId)
    .first();
  if (!dish) throw new HttpError(404, "找不到这道菜。");
  const query = text(args?.query, 60) || dish.name;
  const image = await findDishImage(env, query, user.familyId);
  if (!image) throw new HttpError(404, `没搜到「${query}」合适的图。`);
  await setDishImageRecord(env, dish.id, user.familyId, image);
  return { ok: true, id: dish.id, name: dish.name, image };
}

async function aiFillDishImages(env, args, user) {
  const limit = intIn(args?.limit, 1, 5, 3);
  const rows = await env.DB.prepare(
    "SELECT id, name FROM dishes WHERE family_id = ? AND image = '' ORDER BY id ASC LIMIT ?",
  )
    .bind(user.familyId, limit)
    .all();
  const done = [];
  const missed = [];
  for (const d of rows.results ?? []) {
    const image = await findDishImage(env, d.name, user.familyId);
    if (image) {
      await setDishImageRecord(env, d.id, user.familyId, image);
      done.push(d.name);
    } else {
      missed.push(d.name);
    }
  }
  return { ok: true, done, missed };
}

const AI_ACTIONS = new Set([
  "addDish",
  "addDishes",
  "updateDish",
  "deleteDish",
  "toggleFavorite",
  "placeOrder",
  "addWish",
  "claimWish",
  "deleteWish",
  "claimItem",
  "declineItem",
  "toggleItemDone",
  "setOrderStatus",
  "rateOrder",
  "deleteOrder",
  "toggleIngredient",
  "updateMe",
]);

function actionLabel(name, result, args) {
  switch (name) {
    case "addDish":
      return `已加入拿手菜：${text(args?.name, 30) || "这道菜"}`;
    case "addDishes": {
      const added = Array.isArray(result?.added) ? result.added.length : 0;
      const skipped = Array.isArray(result?.skipped) ? result.skipped.length : 0;
      return `一次加了 ${added} 道菜${skipped > 0 ? `（${skipped} 道本来就有，跳过了）` : ""}`;
    }
    case "updateDish":
      return `菜谱改好了：${text(args?.name, 30)}`;
    case "deleteDish":
      return "这道菜删掉了";
    case "toggleFavorite":
      return args?.favorite ? "收藏好了" : "取消收藏了";
    case "placeOrder": {
      const n = Array.isArray(args?.items) ? args.items.length : 0;
      return `下单成功：${text(args?.meal, 4) || "晚餐"} ${n} 道菜，等家人回应`;
    }
    case "addWish":
      return result?.existed ? `想吃清单里已经有「${text(args?.name, 30)}」了` : `加进想吃清单：${text(args?.name, 30)}`;
    case "claimWish":
      return `认领了想吃菜：${text(result?.name, 30) || ""}，已经收进你的拿手菜`;
    case "deleteWish":
      return "从想吃清单删掉了一条";
    case "claimItem":
      return "接单了：这道菜你来做";
    case "declineItem":
      return "这顿做不了，已经告诉家人可以接手";
    case "toggleItemDone":
      return args?.done ? "标记成做好了" : "改回还没做好";
    case "setOrderStatus":
      return `整单状态改成「${text(args?.status, 8)}」`;
    case "rateOrder":
      return `打分好了：${intIn(args?.rating, 0, 5, 0)} 分`;
    case "deleteOrder":
      return "这一单删掉了";
    case "toggleIngredient":
      return `买菜清单更新了：${text(args?.ingredient, 40)} ${args?.checked ? "已买" : "没买"}`;
    case "updateMe":
      return "你的口味/忌口备注更新了";
    default:
      return name;
  }
}

async function runAiAction(env, user, act) {
  const name = typeof act?.action === "string" ? act.action.trim() : "";
  let args = act?.args && typeof act.args === "object" && !Array.isArray(act.args) ? act.args : {};
  const base = { action: name, ok: false, message: "" };
  try {
    if (name === "setDishImage") {
      const r = await aiSetDishImage(env, args, user);
      return { ...base, ok: true, message: `给「${r.name}」配好图了` };
    }
    if (name === "fillDishImages") {
      const r = await aiFillDishImages(env, args, user);
      const doneText = r.done.length > 0 ? `配好了 ${r.done.length} 道：${r.done.join("、")}` : "没找到合适的图";
      const missText = r.done.length > 0 && r.missed.length > 0 ? `；${r.missed.length} 道没搜到` : "";
      return { ...base, ok: true, message: `${doneText}${missText}` };
    }
    if (!AI_ACTIONS.has(name)) return { ...base, message: `没有这个操作：${name || "空"}` };
    if (name === "updateMe") args = { name: user.name, ...args };
    const result = (await ACTIONS[name](env, args, user)) ?? {};
    let message = actionLabel(name, result, args);
    if (name === "addDish" && result.id) {
      const img = await autoDishImage(env, result.id, user.familyId, text(args.imageQuery, 60));
      if (img) message += "，还自动配了张图";
    }
    if (name === "addDishes" && Array.isArray(result.added) && result.added.length > 0) {
      let withImg = 0;
      for (const nm of result.added.slice(0, 2)) {
        const row = await env.DB.prepare("SELECT id FROM dishes WHERE family_id = ? AND name = ? ORDER BY id DESC LIMIT 1")
          .bind(user.familyId, nm)
          .first();
        if (row && (await autoDishImage(env, row.id, user.familyId, ""))) withImg += 1;
      }
      if (withImg > 0) message += `，顺手配了 ${withImg} 张图`;
    }
    return { ...base, ok: true, message, result };
  } catch (e) {
    if (e instanceof HttpError) return { ...base, message: e.message };
    console.error("ai action failed", name, e);
    return { ...base, message: "这个操作没成功，再试一次。" };
  }
}

async function buildAiContext(env, user) {
  const state = await getState(env, {}, user);
  const now = cnTodayParts();
  const lines = [];
  lines.push(`今天是 ${now.date}（${now.wd}），现在大约 ${String(now.hour).padStart(2, "0")}:${String(now.minute).padStart(2, "0")}（北京时间）。`);
  lines.push(`当前登录的是「${user.name}」${user.isSiteOwner ? "（站长）" : ""}，家庭「${state.family?.name ?? "我的家"}」。`);
  const members = (state.members ?? []).map(
    (m) => `${m.name}${m.isMe ? "（就是当前用户）" : ""}${m.isOwner ? "（家庭主）" : ""}${m.tasteNote ? `[忌口：${m.tasteNote}]` : ""}`,
  );
  lines.push(`家庭成员：${members.join("、") || "暂无"}`);
  const dishes = state.dishes ?? [];
  lines.push(`家庭拿手菜 ${dishes.length} 道（编号|菜名|分类|谁的拿手菜|用时|辣度|图片|其他）：`);
  for (const d of dishes.slice(0, 120)) {
    const sp = ["不辣", "微辣", "中辣", "很辣"][d.spice] ?? "辣度未填";
    const extra = [
      d.favorite ? "我收藏了" : "",
      d.timesOrdered > 0 ? `点过${d.timesOrdered}次` : "",
      d.steps ? "有做法" : "没写做法",
    ]
      .filter(Boolean)
      .join("，");
    lines.push(
      `${d.id}|${d.name}|${d.category}|${d.owner || "未署名"}|${d.minutes > 0 ? `${d.minutes}分钟` : "用时未填"}|${sp}|${d.image ? "有图" : "无图"}|${extra}`,
    );
  }
  if (dishes.length > 120) lines.push("（菜谱太多，只列了前 120 道）");
  const active = (state.orders ?? []).filter((o) => o.status === "待做" || o.status === "做着呢");
  if (active.length > 0) {
    lines.push("进行中的订单（订单编号|日期|餐次|状态|谁点的；下面每行是一道点单明细）：");
    for (const o of active) {
      lines.push(`订单#${o.id}|${o.mealDate}|${o.meal}|${o.status}|${o.orderedBy}点的${o.note ? `|整单备注：${o.note}` : ""}`);
      for (const it of o.items ?? []) {
        lines.push(
          `  明细#${it.id}|${it.dishName}×${it.qty}|主人:${it.owner || "未分人"}|${it.cook ? `接单:${it.cook}` : it.declined ? "做不了" : "没人接"}|${it.done ? "已做好" : "没做好"}${it.note ? `|备注:${it.note}` : ""}`,
        );
      }
    }
  } else {
    lines.push("现在没有进行中的订单。");
  }
  const recent = (state.orders ?? []).filter((o) => o.status !== "待做" && o.status !== "做着呢").slice(0, 5);
  if (recent.length > 0) {
    lines.push("最近的订单（编号|日期|餐次|状态|点的菜）：");
    for (const o of recent) {
      lines.push(
        `订单#${o.id}|${o.mealDate}|${o.meal}|${o.status}|${(o.items ?? []).map((i) => `${i.dishName}×${i.qty}`).join("、")}${o.rating ? `|已打${o.rating}分` : ""}`,
      );
    }
  }
  const wishes = state.wishes ?? [];
  if (wishes.length > 0) {
    lines.push("想吃清单（编号|菜名|分类|谁想吃|备注）：");
    for (const w of wishes.slice(0, 60)) lines.push(`${w.id}|${w.name}|${w.category}|${w.createdBy || "家人"}|${w.note || ""}`);
  } else {
    lines.push("想吃清单是空的。");
  }
  return lines.join("\n");
}

async function handleAi(request, env, user) {
  if (request.method !== "POST") return json({ error: "这个接口只收 POST。" }, 405);
  const keyRes = await resolveAiKey(request, env, user);
  if (keyRes.error) return keyRes.error;
  const key = keyRes.key;

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "提交内容不是有效的 JSON。" }, 400);
  }
  const history = Array.isArray(body?.messages) ? body.messages.slice(-12) : [];
  const hasUser = history.some((m) => m?.role === "user" && normalizeAiUserContent(m.content) !== "");
  if (!hasUser) return json({ error: "先说说想做什么。" }, 400);

  const baseUrl = (env.AI_BASE_URL || "https://www.cctq.ai/v1").replace(/\/$/, "");
  const model = env.AI_MODEL || "deepseek-v4.1-flash";
  const headers = {
    "content-type": "application/json",
    authorization: `Bearer ${key}`,
    accept: "text/event-stream",
    "user-agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    origin: new URL(baseUrl).origin,
    referer: `${new URL(baseUrl).origin}/`,
  };

  const system = aiAgentSystem(await buildAiContext(env, user));
  const variants = [];
  if (env.AI_REMINDER === "1") variants.push({ reminder: true, thinking: true });
  variants.push({ reminder: false, thinking: true }, { reminder: false, thinking: false });
  let lastError = "AI 生成失败，再试一次。";
  let upstream = null;
  for (const v of variants) {
    const payload = {
      model,
      messages: buildAiMessages(system, history, v.reminder),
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
      upstream = res;
      break;
    }
    const raw = await res.text().catch(() => "");
    lastError = aiErrorMessage(res.status, raw);
    if (res.status !== 400 && res.status !== 422) break;
  }
  if (!upstream) return json({ error: lastError }, 502);

  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const writeEvent = async (obj) => {
    await writer.write(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
  };
  (async () => {
    try {
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let sseBuf = "";
      let content = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) await writer.write(value);
        sseBuf += decoder.decode(value, { stream: true });
        let nl;
        while ((nl = sseBuf.indexOf("\n")) >= 0) {
          const line = sseBuf.slice(0, nl).trim();
          sseBuf = sseBuf.slice(nl + 1);
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const j = JSON.parse(payload);
            const c = j?.choices?.[0]?.delta?.content;
            if (typeof c === "string") content += c;
          } catch {
          }
        }
      }
      const parsed = parseAiJson(content);
      const firstReply = typeof parsed?.reply === "string" ? parsed.reply.trim().slice(0, 800) : "";
      if (!parsed) {
        await writeEvent({ eatEvent: { kind: "final", reply: content.trim().slice(0, 2000) || "AI 没有返回内容，再试一次。" } });
        await writer.write(encoder.encode("data: [DONE]\n\n"));
        return;
      }
      const rawActions = Array.isArray(parsed.actions) ? parsed.actions.slice(0, 8) : [];
      if (rawActions.length === 0) {
        await writeEvent({ eatEvent: { kind: "final", reply: firstReply || "好的。" } });
        await writer.write(encoder.encode("data: [DONE]\n\n"));
        return;
      }
      const results = [];
      for (const act of rawActions) {
        const r = await runAiAction(env, user, act);
        results.push(r);
        await writeEvent({ eatEvent: { kind: "action", action: r.action, ok: r.ok, message: r.message } });
      }
      let finalReply = firstReply || "办好了。";
      try {
        const round2 = [
          ...buildAiMessages(system, history, false),
          { role: "assistant", content: content.slice(0, 12000) },
          {
            role: "user",
            content: `（系统消息，不是用户说的）上面这些操作刚才已经由系统执行，实际结果如下：\n${JSON.stringify(
              results.map((r) => ({ action: r.action, ok: r.ok, message: r.message })),
            )}\n请用一两句中文把实际结果告诉用户；只说真的成功了的事，失败的要如实说。只输出 JSON：{"reply":"..."}。`,
          },
        ];
        const res2 = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: { ...headers, accept: "application/json" },
          body: JSON.stringify({
            model,
            messages: round2,
            response_format: { type: "json_object" },
            max_tokens: 1200,
            stream: false,
          }),
        });
        if (res2.ok) {
          const j2 = await res2.json().catch(() => null);
          const c2 = j2?.choices?.[0]?.message?.content;
          const p2 = parseAiJson(typeof c2 === "string" ? c2 : "");
          if (p2 && typeof p2.reply === "string" && p2.reply.trim()) finalReply = p2.reply.trim().slice(0, 800);
        }
      } catch {
      }
      await writeEvent({ eatEvent: { kind: "final", reply: finalReply } });
      await writer.write(encoder.encode("data: [DONE]\n\n"));
    } catch (e) {
      console.error("ai agent failed", e);
      try {
        await writeEvent({ eatEvent: { kind: "error", message: "AI 处理到一半出错了，再试一次。" } });
        await writer.write(encoder.encode("data: [DONE]\n\n"));
      } catch {
      }
    } finally {
      try {
        await writer.close();
      } catch {
      }
    }
  })();

  return new Response(readable, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
    },
  });
}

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

async function handleFeedback(request, env, user) {
  if (!(await canUseSiteAi(env, user))) {
    return json(
      {
        ok: false,
        code: "need_site_family",
        error: "许愿只有站长家能用：别的家庭暂时还提不了，有事直接找站长说一声。",
      },
      403,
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
    const p = url.pathname;

    if (isStaticAsset(p)) return env.ASSETS.fetch(request);

    if (p === "/api/login") return handleLogin(request, env);
    if (p === "/api/register") return handleRegister(request, env);
    if (p === "/api/logout") return handleLogout(request, env);
    if (p === "/api/me") return handleMe(request, env);
    const user = await getSessionUser(request, env);
    const isApi = p.startsWith("/api/") || p === "/actions" || p.startsWith("/actions/");

    if (!user) {
      if (isApi) return json({ error: "先登录。", code: "need_login" }, 401);
      return env.ASSETS.fetch(request);
    }

    if (p === "/api/feedback") {
      if (request.method !== "POST") {
        return json({ ok: false, error: "这个接口只收 POST 提交。" }, 405);
      }
      return handleFeedback(request, env, user);
    }
    if (p === "/api/upload") return handleUpload(request, env, user);
    if (p.startsWith("/api/img/")) return handleImage(request, env, url, user);
    if (p === "/api/ai-recipe") return handleAi(request, env, user);
    if (p === "/actions" || p.startsWith("/actions/")) {
      return handleActions(request, env, user);
    }
    return env.ASSETS.fetch(request);
  },
};

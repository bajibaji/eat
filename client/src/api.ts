
export type Category = "荤菜" | "素菜" | "汤" | "主食" | "凉菜" | "甜品" | "饮料" | "锅物" | "小吃";
export type Meal = "早餐" | "午餐" | "晚餐";
export type OrderStatus = "待做" | "做着呢" | "开饭了" | "已取消";

export type Dish = {
  id: number;
  name: string;
  category: Category;
  ingredients: string;
  steps: string;
  minutes: number;
  spice: number;
  owner: string;
  ownerId: number | null;
  favorite: boolean;
  timesOrdered: number;
  image: string;
};

export type OrderItem = {
  id: number;
  dishId: number | null;
  dishName: string;
  qty: number;
  note: string;
  done: boolean;
  owner: string;
  ownerId: number | null;
  cook: string;
  cookId: number | null;
  declined: boolean;
  ingredients: string;
  steps: string;
  minutes: number | null;
  image: string;
};

export type Wish = {
  id: number;
  name: string;
  category: Category;
  note: string;
  createdBy: string;
  createdById: number | null;
  createdAt: string;
};

export type WishHistory = {
  id: number;
  name: string;
  category: Category;
  createdBy: string;
  claimedBy: string;
  claimedAt: string;
};

export type Order = {
  id: number;
  mealDate: string;
  meal: Meal;
  orderedBy: string;
  note: string;
  status: OrderStatus;
  rating: number;
  createdAt: string;
  items: OrderItem[];
  checkedIngredients: string[];
};

export type SessionUser = {
  id: number;
  username: string;
  name: string;
  isOwner: boolean;
  isSiteOwner: boolean;
  siteAi: boolean;
  tasteNote?: string;
  hasAiKey: boolean;
  aiKeyHint: string;
};

export type FamilyInfo = {
  id: number;
  name: string;
  inviteCode: string;
  isOwner: boolean;
};

export type Member = {
  id: number;
  name: string;
  isOwner: boolean;
  isSiteOwner: boolean;
  isMe: boolean;
  tasteNote?: string;
};

export type Session = { user: SessionUser; family: FamilyInfo | null; members: Member[] };

export type State = {
  dishes: Dish[];
  orders: Order[];
  wishes: Wish[];
  wishHistory?: WishHistory[];
  family: FamilyInfo | null;
  members: Member[];
  user: SessionUser;
};

export type DishInput = {
  name: string;
  category: Category;
  ingredients: string;
  steps: string;
  minutes: number;
  spice: number;
  ownerId?: number | null;
  owner?: string;
  image?: string;
};

export class ApiError extends Error {
  code: string;
  constructor(message: string, code = "") {
    super(message);
    this.name = "ApiError";
    this.code = code;
  }
}

function needLogin(res: Response): boolean {
  if (res.status !== 401) return false;
  window.dispatchEvent(new Event("eat:unauthorized"));
  return true;
}

async function rpc<T>(action: string, args: unknown = {}): Promise<T> {
  const res = await fetch("/actions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, args }),
  });
  if (needLogin(res)) throw new ApiError("登录过期了，重新登录一下。", "need_login");
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const rec = data && typeof data === "object" ? (data as { error?: unknown; code?: unknown }) : null;
    const msg = typeof rec?.error === "string" ? rec.error : `请求失败（${res.status}）`;
    throw new ApiError(msg, typeof rec?.code === "string" ? rec.code : "");
  }
  return data as T;
}

async function authPost(path: string, body: unknown): Promise<void> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return;
  const data: unknown = await res.json().catch(() => null);
  const msg =
    data && typeof data === "object" && typeof (data as { error?: unknown }).error === "string"
      ? (data as { error: string }).error
      : `请求失败（${res.status}）`;
  throw new ApiError(msg);
}

export type RegisterInput = {
  username: string;
  password: string;
  name: string;
  familyMode?: "create" | "join";
  familyName?: string;
  inviteCode?: string;
};

export const auth = {
  me: async (): Promise<{ session: Session | null; needsSetup: boolean }> => {
    const res = await fetch("/api/me");
    if (res.status === 401) {
      const d = (await res.json().catch(() => null)) as { needsSetup?: unknown } | null;
      return { session: null, needsSetup: Boolean(d?.needsSetup) };
    }
    if (!res.ok) throw new Error(`没连上服务器（${res.status}），稍后再试。`);
    return { session: (await res.json()) as Session, needsSetup: false };
  },
  login: (username: string, password: string) => authPost("/api/login", { username, password }),
  register: (input: RegisterInput) => authPost("/api/register", input),
  logout: async (): Promise<void> => {
    await fetch("/api/logout", { method: "POST" });
  },
};

export const api = {
  getState: () => rpc<State>("getState"),
  addDish: (args: DishInput) => rpc<{ id: number }>("addDish", args),
  addDishes: (args: {
    dishes: DishInput[];
    ownerId?: number | null;
    owner?: string;
    fromOrderItems?: { itemId: number; name: string }[];
  }) => rpc<{ added: string[]; skipped: string[]; failed: string[]; linked?: number }>("addDishes", args),
  updateDish: (args: DishInput & { id: number }) => rpc<{ ok: true }>("updateDish", args),
  deleteDish: (args: { id: number }) => rpc<{ ok: true }>("deleteDish", args),
  mergeDish: (args: { keepId: number; dropId: number }) =>
    rpc<{ ok: true; keepId: number; name: string }>("mergeDish", args),
  toggleFavorite: (args: { id: number; favorite: boolean }) => rpc<{ ok: true }>("toggleFavorite", args),
  placeOrder: (args: {
    mealDate: string;
    meal: Meal;
    orderedBy: string;
    note: string;
    items: {
      dishId: number;
      dishName: string;
      qty: number;
      note: string;
    }[];
  }) => rpc<{ id: number }>("placeOrder", args),
  addWish: (args: { name: string; category?: Category; note?: string }) =>
    rpc<{ id: number; existed: boolean }>("addWish", args),
  deleteWish: (args: { id: number }) => rpc<{ ok: true }>("deleteWish", args),
  claimWish: (args: { id: number }) =>
    rpc<{ dishId: number; name: string; existed: boolean }>("claimWish", args),
  claimItem: (args: { itemId: number }) => rpc<{ ok: true }>("claimItem", args),
  declineItem: (args: { itemId: number }) => rpc<{ ok: true }>("declineItem", args),
  setOrderStatus: (args: { id: number; status: OrderStatus }) => rpc<{ ok: true }>("setOrderStatus", args),
  toggleItemDone: (args: { itemId: number; done: boolean }) => rpc<{ ok: true }>("toggleItemDone", args),
  rateOrder: (args: { id: number; rating: number }) => rpc<{ ok: true }>("rateOrder", args),
  deleteOrder: (args: { id: number }) => rpc<{ ok: true }>("deleteOrder", args),
  toggleIngredient: (args: { orderId: number; ingredient: string; checked: boolean }) =>
    rpc<{ ok: true }>("toggleIngredient", args),
  updateMe: (args: { name: string; tasteNote?: string }) => rpc<{ ok: true }>("updateMe", args),
  setAiKey: (args: { key: string }) =>
    rpc<{ ok: true; hasAiKey: boolean; aiKeyHint: string }>("setAiKey", args),
  createFamily: (args: { name: string }) => rpc<{ ok: true }>("createFamily", args),
  joinFamily: (args: { code: string }) => rpc<{ ok: true }>("joinFamily", args),
  leaveFamily: () => rpc<{ ok: true }>("leaveFamily"),
  removeMember: (args: { memberId: number }) => rpc<{ ok: true }>("removeMember", args),
  regenerateInvite: () => rpc<{ ok: true; inviteCode: string }>("regenerateInvite"),
};


export async function compressImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const max = 1280;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", 0.82),
  );
  return blob ?? file;
}

export async function uploadImage(file: File): Promise<string> {
  const blob = await compressImage(file);
  const form = new FormData();
  form.append("file", blob, "dish.webp");
  const res = await fetch("/api/upload", { method: "POST", body: form });
  if (needLogin(res)) throw new ApiError("登录过期了，重新登录一下。", "need_login");
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok || !data || typeof data !== "object" || typeof (data as { url?: unknown }).url !== "string") {
    const msg =
      data && typeof data === "object" && typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : `上传失败（${res.status}）`;
    throw new ApiError(msg);
  }
  return (data as { url: string }).url;
}


export type AiContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string; detail?: "low" | "high" | "auto" } };

export type AiMessage =
  | { role: "user"; content: string | AiContentPart[] }
  | { role: "assistant"; content: string };

export type AiDelta = { reasoning?: string; content?: string };

export type AiActionEvent = { action: string; ok: boolean; message: string };

export async function imageForAi(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const max = 768;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("这张图处理不了，换一张试试。");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return canvas.toDataURL("image/webp", 0.78);
}

function extractAiJson(text: string): { reply?: unknown; actions?: unknown } | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const tryParse = (s: string): unknown => {
    try {
      return JSON.parse(s);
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
  return j && typeof j === "object" ? (j as { reply?: unknown; actions?: unknown }) : null;
}

export async function aiAgent(
  messages: AiMessage[],
  onDelta?: (d: AiDelta) => void,
  onAction?: (e: AiActionEvent) => void,
): Promise<{ reply: string; raw: string; reasoning: string }> {
  const res = await fetch("/api/ai-recipe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages }),
  });
  if (needLogin(res)) throw new ApiError("登录过期了，重新登录一下。", "need_login");
  if (!res.ok) {
    const data: unknown = await res.json().catch(() => null);
    const rec = data && typeof data === "object" ? (data as { error?: unknown; code?: unknown }) : null;
    const msg = typeof rec?.error === "string" ? rec.error : `AI 处理失败（${res.status}）`;
    throw new ApiError(msg, typeof rec?.code === "string" ? rec.code : "");
  }
  const reader = res.body?.getReader();
  if (!reader) throw new Error("AI 没有返回内容，再试一次。");
  const decoder = new TextDecoder();
  let buf = "";
  let content = "";
  let reasoning = "";
  let finish = "";
  let reply = "";
  let hadFinal = false;
  let streamError = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      let j: unknown;
      try {
        j = JSON.parse(payload);
      } catch {
        continue;
      }
      const ev = (j as { eatEvent?: unknown }).eatEvent as
        | { kind?: unknown; action?: unknown; ok?: unknown; message?: unknown; reply?: unknown }
        | undefined;
      if (ev && typeof ev === "object") {
        if (ev.kind === "action") {
          onAction?.({ action: String(ev.action ?? ""), ok: Boolean(ev.ok), message: String(ev.message ?? "") });
        } else if (ev.kind === "final") {
          hadFinal = true;
          reply = typeof ev.reply === "string" ? ev.reply : "";
        } else if (ev.kind === "error") {
          streamError = typeof ev.message === "string" && ev.message ? ev.message : "AI 处理到一半出错了，再试一次。";
        }
        continue;
      }
      const choice = (
        j as {
          choices?: { delta?: { reasoning_content?: string; content?: string }; finish_reason?: string }[];
        }
      ).choices?.[0];
      const r = choice?.delta?.reasoning_content;
      const c = choice?.delta?.content;
      if (r) {
        reasoning += r;
        onDelta?.({ reasoning: r });
      }
      if (c) {
        content += c;
        onDelta?.({ content: c });
      }
      if (choice?.finish_reason) finish = choice.finish_reason;
    }
  }
  if (streamError) throw new Error(streamError);
  if (!hadFinal) {
    if (!content.trim()) {
      throw new Error(
        finish === "length" ? "AI 想得太久被截断了，说得简短一点再试一次。" : "AI 这次没生成好，再试一次。",
      );
    }
    const parsed = extractAiJson(content);
    reply = typeof parsed?.reply === "string" ? parsed.reply : content.trim().slice(0, 2000);
  }
  return {
    reply: reply.trim() || "好的。",
    raw: content,
    reasoning,
  };
}

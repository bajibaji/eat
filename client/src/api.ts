// 前端与 Worker 的接口层：POST /actions { action, args }，直接返回结果 JSON。
// 类型在客户端显式写出，和 worker.js 里的实现一一对应。

export type Category = "荤菜" | "素菜" | "汤" | "主食" | "凉菜";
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
  favorite: boolean;
  timesOrdered: number;
  /** 自定义上传的成品图地址；空字符串表示没有，界面回落到内置图或色块 */
  image: string;
};

export type OrderItem = {
  id: number;
  dishId: number | null;
  dishName: string;
  qty: number;
  note: string;
  done: boolean;
  ingredients: string;
  steps: string;
  minutes: number | null;
  image: string;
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

export type State = { dishes: Dish[]; orders: Order[] };

export type DishInput = {
  name: string;
  category: Category;
  ingredients: string;
  steps: string;
  minutes: number;
  spice: number;
  owner: string;
  image?: string;
};

export type NewDishInput = Omit<DishInput, "image"> & { image?: string };

/* 口令过期或没登录：回到登录页重新进 */
function needLogin(res: Response): boolean {
  if (res.status !== 401) return false;
  location.reload();
  return true;
}

async function rpc<T>(action: string, args: unknown = {}): Promise<T> {
  const res = await fetch("/actions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, args }),
  });
  if (needLogin(res)) throw new Error("请先输入家庭口令。");
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      data && typeof data === "object" && typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : `请求失败（${res.status}）`;
    throw new Error(msg);
  }
  return data as T;
}

export const api = {
  getState: () => rpc<State>("getState"),
  addDish: (args: DishInput) => rpc<{ id: number }>("addDish", args),
  updateDish: (args: DishInput & { id: number }) => rpc<{ ok: true }>("updateDish", args),
  deleteDish: (args: { id: number }) => rpc<{ ok: true }>("deleteDish", args),
  toggleFavorite: (args: { id: number; favorite: boolean }) => rpc<{ ok: true }>("toggleFavorite", args),
  placeOrder: (args: {
    mealDate: string;
    meal: Meal;
    orderedBy: string;
    note: string;
    items: {
      dishId: number | null;
      dishName: string;
      qty: number;
      note: string;
      newDish: NewDishInput | null;
    }[];
  }) => rpc<{ id: number }>("placeOrder", args),
  setOrderStatus: (args: { id: number; status: OrderStatus }) => rpc<{ ok: true }>("setOrderStatus", args),
  toggleItemDone: (args: { itemId: number; done: boolean }) => rpc<{ ok: true }>("toggleItemDone", args),
  rateOrder: (args: { id: number; rating: number }) => rpc<{ ok: true }>("rateOrder", args),
  deleteOrder: (args: { id: number }) => rpc<{ ok: true }>("deleteOrder", args),
  toggleIngredient: (args: { orderId: number; ingredient: string; checked: boolean }) =>
    rpc<{ ok: true }>("toggleIngredient", args),
  renameOwner: (args: { from: string; to: string }) => rpc<{ ok: true }>("renameOwner", args),
};

/* ---------- 自定义图片上传 ---------- */

/** 把图片压到最长边 1280、转 webp，三人手机流量友好，传上去也就一两百 KB */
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
  if (needLogin(res)) throw new Error("请先输入家庭口令。");
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok || !data || typeof data !== "object" || typeof (data as { url?: unknown }).url !== "string") {
    const msg =
      data && typeof data === "object" && typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : `上传失败（${res.status}）`;
    throw new Error(msg);
  }
  return (data as { url: string }).url;
}

/* ---------- AI 生成菜谱（DeepSeek 官方 API：思考模式 + 流式 + 图像理解） ---------- */

export type AiRecipe = {
  name: string;
  category: Category;
  ingredients: string;
  steps: string;
  minutes: number;
  spice: number;
};

export type AiContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string; detail?: "low" | "high" | "auto" } };

export type AiMessage =
  | { role: "user"; content: string | AiContentPart[] }
  | { role: "assistant"; content: string };

export type AiDelta = { reasoning?: string; content?: string };

/** 给 AI 看的图：压到最长边 768 的 webp data URL（官方图像理解支持 webp 的 data URL） */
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

function extractAiJson(text: string): { reply?: unknown; dish?: unknown } | null {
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
  return j && typeof j === "object" ? (j as { reply?: unknown; dish?: unknown }) : null;
}

/**
 * 流式调用 /api/ai-recipe（Worker 透传上游 SSE）：
 * - reasoning_content → onDelta({ reasoning }) 实时显示思考过程；
 * - content → onDelta({ content })，结束后是完整 JSON（reply + dish）。
 */
export async function aiRecipe(
  messages: AiMessage[],
  onDelta?: (d: AiDelta) => void,
): Promise<{ reply: string; dish: AiRecipe; raw: string; reasoning: string }> {
  const res = await fetch("/api/ai-recipe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages }),
  });
  if (needLogin(res)) throw new Error("请先输入家庭口令。");
  if (!res.ok) {
    const data: unknown = await res.json().catch(() => null);
    const msg =
      data && typeof data === "object" && typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : `生成失败（${res.status}）`;
    throw new Error(msg);
  }
  const reader = res.body?.getReader();
  if (!reader) throw new Error("AI 没有返回内容，再试一次。");
  const decoder = new TextDecoder();
  let buf = "";
  let content = "";
  let reasoning = "";
  let finish = "";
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
  if (!content.trim()) {
    throw new Error(
      finish === "length" ? "AI 想得太久被截断了，说得简短一点再试一次。" : "AI 这次没生成好，再试一次。",
    );
  }
  const parsed = extractAiJson(content);
  const d = parsed?.dish as Partial<AiRecipe> | undefined;
  if (!parsed || !d || typeof d.name !== "string" || !d.name.trim()) {
    throw new Error("AI 这次没生成好，再试一次。");
  }
  const cat = String(d.category);
  const dish: AiRecipe = {
    name: d.name.trim().slice(0, 30),
    category: (["荤菜", "素菜", "汤", "主食", "凉菜"].includes(cat) ? cat : "荤菜") as Category,
    ingredients: typeof d.ingredients === "string" ? d.ingredients.slice(0, 500) : "",
    steps: typeof d.steps === "string" ? d.steps.replace(/\r/g, "").slice(0, 1500) : "",
    minutes: Math.min(600, Math.max(1, Math.round(Number(d.minutes)) || 20)),
    spice: Math.min(3, Math.max(0, Math.round(Number(d.spice)) || 0)),
  };
  return {
    reply: typeof parsed.reply === "string" ? parsed.reply.slice(0, 300) : "",
    dish,
    raw: content,
    reasoning,
  };
}

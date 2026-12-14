// 本地 Worker 冒烟测试：把所有 action、图片上传、AI 未配置提示走一遍。
const base = process.argv[2] ?? "http://127.0.0.1:8787";
let failed = 0;

async function action(name, args = {}) {
  const res = await fetch(`${base}/actions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: name, args }),
  });
  const data = await res.json();
  return { status: res.status, data };
}

function check(label, cond, extra) {
  if (cond) console.log(`✓ ${label}`);
  else {
    failed += 1;
    console.log(`✗ ${label}`, extra ?? "");
  }
}

const before = await action("getState");
check("getState 返回 dishes/orders", Array.isArray(before.data.dishes) && Array.isArray(before.data.orders), before);

const added = await action("addDish", {
  name: "测试番茄牛腩",
  category: "荤菜",
  ingredients: "牛腩、番茄、洋葱",
  steps: "牛腩焯水。\n番茄炒出汁。\n小火炖40分钟。",
  minutes: 50,
  spice: 0,
  owner: "佳哥",
});
check("addDish 返回 id", added.data.id > 0, added);

const withDish = await action("getState");
check("getState 能看到新菜", withDish.data.dishes.some((d) => d.id === added.data.id), withDish.data.dishes.at(-1));

const ordered = await action("placeOrder", {
  mealDate: new Date().toISOString().slice(0, 10),
  meal: "晚餐",
  orderedBy: "卷哥",
  note: "少放盐",
  items: [
    { dishId: added.data.id, dishName: "测试番茄牛腩", qty: 2, note: "多汤", newDish: null },
    {
      dishId: null,
      dishName: "测试蛋炒饭",
      qty: 1,
      note: "",
      newDish: {
        name: "测试蛋炒饭",
        category: "主食",
        ingredients: "米饭、鸡蛋",
        steps: "炒。",
        minutes: 10,
        spice: 0,
        owner: "",
      },
    },
  ],
});
check("placeOrder 返回 id", ordered.data.id > 0, ordered);

const afterOrder = await action("getState");
const order = afterOrder.data.orders.find((o) => o.id === ordered.data.id);
check("点单已入库", Boolean(order), afterOrder.data.orders[0]);
check("点单项 2 道", order?.items.length === 2, order?.items);
check("推荐菜自动进菜谱", afterOrder.data.dishes.some((d) => d.name === "测试蛋炒饭"), afterOrder.data.dishes.map((d) => d.name));
const itemId = order?.items?.[0]?.id;

const started = await action("setOrderStatus", { id: ordered.data.id, status: "做着呢" });
check("setOrderStatus", started.data.ok === true, started);
const done = await action("toggleItemDone", { itemId, done: true });
check("toggleItemDone", done.data.ok === true, done);
const ing = await action("toggleIngredient", { orderId: ordered.data.id, ingredient: "牛腩", checked: true });
check("toggleIngredient", ing.data.ok === true, ing);
const rated = await action("rateOrder", { id: ordered.data.id, rating: 5 });
check("rateOrder", rated.data.ok === true, rated);
const fav = await action("toggleFavorite", { id: added.data.id, favorite: true });
check("toggleFavorite", fav.data.ok === true, fav);

const updated = await action("updateDish", {
  id: added.data.id,
  name: "测试番茄牛腩",
  category: "荤菜",
  ingredients: "牛腩、番茄、洋葱、土豆",
  steps: "牛腩焯水。\n番茄炒出汁。\n加土豆炖40分钟。",
  minutes: 55,
  spice: 1,
  owner: "佳哥",
});
check("updateDish", updated.data.ok === true, updated);

const renamed = await action("renameOwner", { from: "佳哥", to: "测试改名" });
check("renameOwner", renamed.data.ok === true, renamed);

// 上传图片
const buf = await (await import("node:fs/promises")).readFile("client/public/dishes/dish-02.jpg");
const form = new FormData();
form.append("file", new Blob([buf], { type: "image/jpeg" }), "dish.jpg");
const upRes = await fetch(`${base}/api/upload`, { method: "POST", body: form });
const up = await upRes.json();
check("upload 返回 url", typeof up.url === "string" && up.url.startsWith("/api/img/"), up);
if (typeof up.url === "string") {
  const imgRes = await fetch(`${base}${up.url}`);
  check("图片能取回", imgRes.ok && imgRes.headers.get("content-type")?.startsWith("image/"), {
    status: imgRes.status,
    type: imgRes.headers.get("content-type"),
  });
}

// AI 未配置
const aiRes = await fetch(`${base}/api/ai-recipe`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ messages: [{ role: "user", content: "来个下饭的" }] }),
});
const ai = await aiRes.json().catch(() => null);
check("AI 未配密钥时 503 并说明", aiRes.status === 503 && String(ai?.error).includes("DEEPSEEK_API_KEY"), {
  status: aiRes.status,
  ai,
});

// 清理
const delOrder = await action("deleteOrder", { id: ordered.data.id });
check("deleteOrder", delOrder.data.ok === true, delOrder);
const delDish = await action("deleteDish", { id: added.data.id });
check("deleteDish", delDish.data.ok === true, delDish);

console.log(failed === 0 ? "\n全部通过" : `\n${failed} 项失败`);
process.exit(failed === 0 ? 0 : 1);

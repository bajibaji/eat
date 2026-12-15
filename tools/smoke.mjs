const base = process.argv[2] ?? "http://127.0.0.1:8787";
let failed = 0;

function check(label, cond, extra) {
  if (cond) console.log(`✓ ${label}`);
  else {
    failed += 1;
    console.log(`✗ ${label}`, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : "");
  }
}

class Client {
  cookie = "";
  async fetch(path, init = {}) {
    const headers = { ...(init.headers ?? {}) };
    if (this.cookie) headers.cookie = this.cookie;
    const res = await fetch(`${base}${path}`, { ...init, headers });
    const sc = res.headers.get("set-cookie");
    if (sc) {
      const m = sc.match(/eat_session=([^;]*)/);
      if (m) this.cookie = m[1] ? `eat_session=${m[1]}` : "";
    }
    return res;
  }
  async action(name, args = {}) {
    const res = await this.fetch("/actions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: name, args }),
    });
    return { status: res.status, data: await res.json().catch(() => null) };
  }
  async post(path, body) {
    const res = await this.fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: res.status, data: await res.json().catch(() => null) };
  }
  async me() {
    const res = await this.fetch("/api/me");
    return { status: res.status, data: await res.json().catch(() => null) };
  }
}

const stamp = Date.now().toString(36).slice(-5);
const anon = new Client();

const anonState = await anon.action("getState");
check("未登录 getState 返回 401", anonState.status === 401, anonState);

const anonMe = await anon.me();
check("未登录 /api/me 返回 401 并带 needsSetup", anonMe.status === 401 && typeof anonMe.data?.needsSetup === "boolean", anonMe);

const owner = new Client();
const isFirstRun = Boolean(anonMe.data?.needsSetup);
let ownerName;
if (isFirstRun) {
  ownerName = `站长${stamp}`;
  const reg = await owner.post("/api/register", {
    username: ownerName,
    password: "secret123",
    name: "佳哥",
    familyName: "测试之家",
  });
  check("首个注册成为站长", reg.status === 200, reg);
} else {
  ownerName = `站长${stamp}`;
  const reg = await owner.post("/api/register", {
    username: ownerName,
    password: "secret123",
    name: "佳哥",
    familyMode: "create",
    familyName: `测试之家${stamp}`,
  });
  check("注册并创建家庭", reg.status === 200, reg);
}

const ownerMe = await owner.me();
check("站长 /api/me 有家庭", ownerMe.status === 200 && ownerMe.data?.family?.id > 0, ownerMe);
check("站长是家庭主", ownerMe.data?.user?.isOwner === true, ownerMe.data?.user);
if (isFirstRun) {
  check("首个注册的账号 isSiteOwner 为 true", ownerMe.data?.user?.isSiteOwner === true, ownerMe.data?.user);
} else {
  check("已有站点时后注册的家庭主不是站长", ownerMe.data?.user?.isSiteOwner === false, ownerMe.data?.user);
}
const inviteCode = ownerMe.data?.family?.inviteCode;
check("有 6 位家庭码", typeof inviteCode === "string" && inviteCode.length >= 6, inviteCode);
const ownerId = ownerMe.data?.user?.id;
const ownerFamilyId = ownerMe.data?.family?.id;

const badLogin = await new Client().post("/api/login", { username: ownerName, password: "wrongpass" });
check("错误密码 401", badLogin.status === 401, badLogin);

const relogin = new Client();
const loginOk = await relogin.post("/api/login", { username: ownerName.toUpperCase(), password: "secret123" });
check("用户名不区分大小写登录成功", loginOk.status === 200, loginOk);

const before = await owner.action("getState");
check("getState 返回 dishes/orders/members", Array.isArray(before.data?.dishes) && Array.isArray(before.data?.orders) && Array.isArray(before.data?.members), before.data && Object.keys(before.data));
check("老数据被首个家庭接管（family 一致）", before.data?.family?.id === ownerFamilyId, before.data?.family);

const added = await owner.action("addDish", {
  name: `测试番茄牛腩${stamp}`,
  category: "荤菜",
  ingredients: "牛腩、番茄、洋葱",
  steps: "牛腩焯水。\n番茄炒出汁。\n小火炖40分钟。",
  minutes: 50,
  spice: 0,
  ownerId,
});
check("addDish 返回 id", added.data?.id > 0, added);

const unowned = await owner.action("addDish", {
  name: `测试未署名${stamp}`,
  category: "素菜",
  ingredients: "白菜",
  steps: "炒。",
  minutes: 5,
  spice: 0,
  ownerId: null,
});
check("addDish 未署名", unowned.data?.id > 0, unowned);

const dupDish = await owner.action("addDish", {
  name: `测试番茄牛腩${stamp}`,
  category: "荤菜",
  ingredients: "",
  steps: "",
  minutes: 0,
  spice: -1,
  ownerId,
});
check("同人同名菜重复添加返回 409", dupDish.status === 409, dupDish);

const raceDish = {
  name: `测试并发菜${stamp}`,
  category: "素菜",
  ingredients: "",
  steps: "",
  minutes: 0,
  spice: -1,
  ownerId,
};
const raceResults = await Promise.all([
  owner.action("addDish", raceDish),
  owner.action("addDish", raceDish),
]);
check("同人同名菜并发添加只成功一道", raceResults.filter((r) => r.status === 200).length === 1 && raceResults.filter((r) => r.status === 409).length === 1, raceResults);

const dupDishRename = await owner.action("updateDish", {
  id: unowned.data?.id,
  name: `测试番茄牛腩${stamp}`,
  category: "荤菜",
  ingredients: "",
  steps: "",
  minutes: 0,
  spice: -1,
  ownerId,
});
check("改名撞上同人已有菜返回 409", dupDishRename.status === 409, dupDishRename);

const withDish = await owner.action("getState");
const dishRow = withDish.data?.dishes?.find((d) => d.id === added.data?.id);
check("getState 能看到新菜且归属站长", Boolean(dishRow) && dishRow.ownerId === ownerId && dishRow.owner === "佳哥", dishRow);
const unownedRow = withDish.data?.dishes?.find((d) => d.id === unowned.data?.id);
check("未署名菜 owner 为空、ownerId 为 null", Boolean(unownedRow) && unownedRow.owner === "" && unownedRow.ownerId === null, unownedRow);

const freeOrder = await owner.action("placeOrder", {
  mealDate: new Date().toISOString().slice(0, 10),
  meal: "晚餐",
  note: "",
  items: [{ dishId: null, dishName: `测试蛋炒饭${stamp}`, qty: 1, note: "", newDish: null }],
});
check("阶段二：自由菜名不能直接下单（400）", freeOrder.status === 400, freeOrder);
const ghostOrder = await owner.action("placeOrder", {
  mealDate: new Date().toISOString().slice(0, 10),
  meal: "晚餐",
  note: "",
  items: [{ dishId: 999999, dishName: "不存在的菜", qty: 1, note: "", newDish: null }],
});
check("阶段二：不在菜谱里的菜下单 404", ghostOrder.status === 404, ghostOrder);

const ordered = await owner.action("placeOrder", {
  mealDate: new Date().toISOString().slice(0, 10),
  meal: "晚餐",
  orderedBy: "随便",
  note: "少放盐",
  items: [{ dishId: added.data?.id, dishName: `测试番茄牛腩${stamp}`, qty: 2, note: "多汤", newDish: null }],
});
check("placeOrder 返回 id", ordered.data?.id > 0, ordered);

const afterOrder = await owner.action("getState");
const order = afterOrder.data?.orders?.find((o) => o.id === ordered.data?.id);
check("点单已入库且署名当前账号", Boolean(order) && order.orderedBy === "佳哥", order);
check("点单项只有家里菜谱这 1 道", order?.items?.length === 1 && order.items[0].dishId === added.data?.id, order?.items);
check("点单项快照了菜谱主人", order?.items?.[0]?.owner === "佳哥" && order?.items?.[0]?.ownerId === ownerId, order?.items?.[0]);
const itemId = order?.items?.[0]?.id;

const started = await owner.action("setOrderStatus", { id: ordered.data?.id, status: "做着呢" });
check("setOrderStatus", started.data?.ok === true, started);
const done = await owner.action("toggleItemDone", { itemId, done: true });
check("toggleItemDone", done.data?.ok === true, done);
const ing = await owner.action("toggleIngredient", { orderId: ordered.data?.id, ingredient: "牛腩", checked: true });
check("toggleIngredient", ing.data?.ok === true, ing);
const rated = await owner.action("rateOrder", { id: ordered.data?.id, rating: 5 });
check("rateOrder", rated.data?.ok === true, rated);
const fav = await owner.action("toggleFavorite", { id: added.data?.id, favorite: true });
check("toggleFavorite", fav.data?.ok === true, fav);

const updated = await owner.action("updateDish", {
  id: added.data?.id,
  name: `测试番茄牛腩${stamp}`,
  category: "荤菜",
  ingredients: "牛腩、番茄、洋葱、土豆",
  steps: "牛腩焯水。\n加土豆炖40分钟。",
  minutes: 55,
  spice: 1,
  ownerId: null,
  owner: "",
});
check("updateDish 改为未署名", updated.data?.ok === true, updated);

const updatedBack = await owner.action("updateDish", {
  id: added.data?.id,
  name: `测试番茄牛腩${stamp}`,
  category: "荤菜",
  ingredients: "牛腩、番茄、洋葱、土豆",
  steps: "牛腩焯水。\n加土豆炖40分钟。",
  minutes: 55,
  spice: 1,
  ownerId,
});
check("updateDish 改回站长", updatedBack.data?.ok === true, updatedBack);

const member = new Client();
const memberName = `卷哥${stamp}`;
const reg2 = await member.post("/api/register", {
  username: memberName,
  password: "secret456",
  name: "卷哥",
  familyMode: "join",
  inviteCode,
});
check("第二个账号凭家庭码加入", reg2.status === 200, reg2);
const memberMe = await member.me();
check("成员不是站长、是同一家庭", memberMe.data?.user?.isSiteOwner === false && memberMe.data?.family?.id === ownerFamilyId && memberMe.data?.user?.isOwner === false, memberMe.data);
const memberId = memberMe.data?.user?.id;
check("家庭成员 2 人", memberMe.data?.members?.length === 2, memberMe.data?.members);

const dupJoin = await new Client().post("/api/register", {
  username: `重名${stamp}`,
  password: "secret456",
  name: "佳哥",
  familyMode: "join",
  inviteCode,
});
check("阶段四：注册加入时同家庭称呼重名 409", dupJoin.status === 409, dupJoin);
const dupRename = await member.action("updateMe", { name: "佳哥" });
check("阶段四：改名撞同家庭成员 409", dupRename.status === 409, dupRename);
const sameRename = await member.action("updateMe", { name: "卷哥" });
check("阶段四：改回自己原来的名字可以", sameRename.data?.ok === true, sameRename);

const memberState = await member.action("getState");
check("成员看到同一份菜谱", memberState.data?.dishes?.some((d) => d.id === added.data?.id), null);
check("阶段四：收藏是每人自己的，家人收藏不串到我这里", memberState.data?.dishes?.find((d) => d.id === added.data?.id)?.favorite === false, memberState.data?.dishes?.find((d) => d.id === added.data?.id));
const memberFav = await member.action("toggleFavorite", { id: added.data?.id, favorite: true });
const memberFavState = await member.action("getState");
check("阶段四：我收藏后我这里显示收藏", memberFav.data?.ok === true && memberFavState.data?.dishes?.find((d) => d.id === added.data?.id)?.favorite === true, memberFav);
const ownerUnfav = await owner.action("toggleFavorite", { id: added.data?.id, favorite: false });
const memberAfterOwnerUnfav = await member.action("getState");
check("阶段四：家人取消收藏不影响我的收藏", ownerUnfav.data?.ok === true && memberAfterOwnerUnfav.data?.dishes?.find((d) => d.id === added.data?.id)?.favorite === true, ownerUnfav);

const wish = await owner.action("addWish", { name: `冒烟想吃菜${stamp}`, category: "荤菜", note: "少辣，周末吃" });
check("addWish 返回 id", wish.data?.id > 0 && wish.data?.existed === false, wish);
const wishDup = await owner.action("addWish", { name: `冒烟想吃菜${stamp}`, category: "荤菜", note: "" });
check("重复许愿返回 existed", wishDup.data?.existed === true && wishDup.data?.id === wish.data?.id, wishDup);
const wishRace = await Promise.all([
  owner.action("addWish", { name: `冒烟并发想吃${stamp}`, category: "素菜", note: "" }),
  member.action("addWish", { name: `冒烟并发想吃${stamp}`, category: "素菜", note: "" }),
]);
check("并发许愿同名只建一条", wishRace.filter((r) => r.data?.existed === false).length === 1 && wishRace[0].data?.id === wishRace[1].data?.id, wishRace);
const wishRaceCleanup = await owner.action("deleteWish", { id: wishRace[0].data?.id });
check("并发许愿清理", wishRaceCleanup.data?.ok === true, wishRaceCleanup);
const withWish = await member.action("getState");
check("成员能看到想吃清单和备注", withWish.data?.wishes?.some((w) => w.id === wish.data?.id && w.note === "少辣，周末吃"), withWish.data?.wishes);
const claimed = await member.action("claimWish", { id: wish.data?.id });
check("成员认领愿望（我会做）", claimed.data?.dishId > 0 && claimed.data?.existed === false, claimed);
const afterClaim = await member.action("getState");
const claimedDish = afterClaim.data?.dishes?.find((d) => d.id === claimed.data?.dishId);
check("认领后菜进认领人菜谱且愿望消失", claimedDish?.owner === "卷哥" && claimedDish?.ownerId === memberId && !afterClaim.data?.wishes?.some((w) => w.id === wish.data?.id), claimedDish);
check("认领记录留在最近认领", afterClaim.data?.wishHistory?.some((w) => w.id === wish.data?.id && w.claimedBy === "卷哥" && w.createdBy === "佳哥"), afterClaim.data?.wishHistory);
const wishAgain = await owner.action("addWish", { name: `冒烟想吃菜${stamp}`, category: "荤菜", note: "" });
check("认领过的菜可再次许愿", wishAgain.data?.existed === false && wishAgain.data?.id !== wish.data?.id, wishAgain);
await owner.action("deleteWish", { id: wishAgain.data?.id });

const memberOrder = await member.action("placeOrder", {
  mealDate: new Date().toISOString().slice(0, 10),
  meal: "午餐",
  note: "",
  items: [{ dishId: added.data?.id, dishName: `测试番茄牛腩${stamp}`, qty: 1, note: "", newDish: null }],
});
check("成员点站长的菜", memberOrder.data?.id > 0, memberOrder);
const moState = await member.action("getState");
const mo = moState.data?.orders?.find((o) => o.id === memberOrder.data?.id);
const moItem = mo?.items?.[0];
check("成员点的单快照主人是站长", moItem?.owner === "佳哥" && moItem?.ownerId === ownerId && moItem?.cook === "", moItem);
const claim1 = await member.action("claimItem", { itemId: moItem?.id });
check("成员接单（我来做）", claim1.data?.ok === true, claim1);
const afterClaimItem = await owner.action("getState");
const ci = afterClaimItem.data?.orders?.find((o) => o.id === memberOrder.data?.id)?.items?.[0];
check("接单后 cook 是成员", ci?.cook === "卷哥" && ci?.cookId === memberId && ci?.declined === false, ci);
check("有人接单后整单自动变做着呢", afterClaimItem.data?.orders?.find((o) => o.id === memberOrder.data?.id)?.status === "做着呢", afterClaimItem.data?.orders?.find((o) => o.id === memberOrder.data?.id)?.status);
const decline = await owner.action("declineItem", { itemId: moItem?.id });
check("菜谱主人说这顿做不了", decline.data?.ok === true, decline);
const afterDecline = await member.action("getState");
const di = afterDecline.data?.orders?.find((o) => o.id === memberOrder.data?.id)?.items?.[0];
check("做不了后 declined 且 cook 清空", di?.declined === true && di?.cook === "", di);
const takeover = await owner.action("claimItem", { itemId: moItem?.id });
check("主人改主意接手", takeover.data?.ok === true, takeover);
const afterTakeover = await member.action("getState");
const ti = afterTakeover.data?.orders?.find((o) => o.id === memberOrder.data?.id)?.items?.[0];
check("接手后 cook 是主人且 declined 清除", ti?.cook === "佳哥" && ti?.declined === false, ti);
const cleanupOrder2 = await owner.action("deleteOrder", { id: memberOrder.data?.id });
check("清理成员点单", cleanupOrder2.data?.ok === true, cleanupOrder2);
const cleanupDish2 = await member.action("deleteDish", { id: claimed.data?.dishId });
check("清理认领的菜", cleanupDish2.data?.ok === true, cleanupDish2);

const badCode = await new Client().post("/api/register", {
  username: ` outsider${stamp}`.trim(),
  password: "secret789",
  name: "外人",
  familyMode: "join",
  inviteCode: "ZZZZZZ",
});
check("错误家庭码注册失败", badCode.status === 400, badCode);

const other = new Client();
const otherReg = await other.post("/api/register", {
  username: `其他家${stamp}`,
  password: "secret789",
  name: "别人",
  familyMode: "create",
  familyName: "别人家",
});
check("创建新家庭", otherReg.status === 200, otherReg);
const otherState = await other.action("getState");
check("别的家庭看不到我们的菜谱和点单", Array.isArray(otherState.data?.dishes) && !otherState.data.dishes.some((d) => d.id === added.data?.id) && !otherState.data.orders.some((o) => o.id === ordered.data?.id), otherState.data && { d: otherState.data.dishes.length, o: otherState.data.orders.length });
const crossOrder = await other.action("setOrderStatus", { id: ordered.data?.id, status: "开餐" });
check("别的家庭改不了我们的订单", crossOrder.status !== 200 || crossOrder.data?.ok !== true, crossOrder);
const crossDish = await other.action("deleteDish", { id: added.data?.id });
check("别的家庭删不掉我们的菜", crossDish.status === 200);
const stillThere = await owner.action("getState");
check("我们的菜还在", stillThere.data?.dishes?.some((d) => d.id === added.data?.id), null);

const expectSharedAi = Boolean(ownerMe.data?.user?.isSiteOwner);
const otherAi = await other.fetch("/api/ai-recipe", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ messages: [{ role: "user", content: "来个下饭的" }] }),
});
const otherAiData = await otherAi.json().catch(() => null);
check("别家账号没填自己的 Key 时 AI 403 need_ai_key", otherAi.status === 403 && otherAiData?.code === "need_ai_key", { status: otherAi.status, data: otherAiData });

const memberAi = await member.fetch("/api/ai-recipe", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ messages: [{ role: "user", content: "来个下饭的" }] }),
});
const memberAiData = memberAi.status === 200 ? null : await memberAi.json().catch(() => null);
if (expectSharedAi) {
  check("站长家成员共用站长部署的 AI 额度（本地没配则 503 提示 DEEPSEEK）", memberAi.status === 200 || (memberAi.status === 503 && String(memberAiData?.error).includes("DEEPSEEK")), { status: memberAi.status, data: memberAiData });
} else {
  check("非站长家账号没填自己的 Key 时 AI 403 need_ai_key", memberAi.status === 403 && memberAiData?.code === "need_ai_key", { status: memberAi.status, data: memberAiData });
}
if (memberAi.status === 200) {
  await memberAi.body?.cancel();
}
const memberSession = await member.me();
check(`站长家成员 /api/me 的 siteAi 与站长身份一致（${expectSharedAi}）`, memberSession.data?.user?.siteAi === expectSharedAi, memberSession.data?.user);
const otherSession = await other.me();
check("别家账号 /api/me 带 siteAi=false", otherSession.data?.user?.siteAi === false, otherSession.data?.user);

const setKey = await member.action("setAiKey", { key: "sk-test-1234567890abcd" });
check("成员保存自己的 Key", setKey.data?.ok === true && setKey.data?.hasAiKey === true && setKey.data?.aiKeyHint === "…abcd", setKey);
const memberMe2 = await member.me();
check("/api/me 返回 hasAiKey 与尾号", memberMe2.data?.user?.hasAiKey === true && memberMe2.data?.user?.aiKeyHint === "…abcd", memberMe2.data?.user);

const badKey = await member.action("setAiKey", { key: "short" });
check("太短的 Key 400", badKey.status === 400, badKey);

const memberFeedback = await member.post("/api/feedback", { title: "", body: "" });
if (expectSharedAi) {
  check("站长家成员许愿空内容 400", memberFeedback.status === 400, memberFeedback);
} else {
  check("非站长家成员许愿 403", memberFeedback.status === 403 && memberFeedback.data?.code === "need_site_family", memberFeedback);
}

if (ownerMe.data?.user?.isSiteOwner) {
  const ownerAi = await owner.fetch("/api/ai-recipe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "来个下饭的" }] }),
  });
  const ownerAiData = ownerAi.status === 200 ? null : await ownerAi.json().catch(() => null);
  const hasDeployedKey = ownerAi.status === 200;
  check("站长 AI 走部署密钥（本地没配则 503 提示 DEEPSEEK）", hasDeployedKey || (ownerAi.status === 503 && String(ownerAiData?.error).includes("DEEPSEEK")), { status: ownerAi.status, data: ownerAiData });
  if (hasDeployedKey) {
    await ownerAi.body?.cancel();
  }
}

const buf = await (await import("node:fs/promises")).readFile("client/public/dishes/dish-02.jpg");
const form = new FormData();
form.append("file", new Blob([buf], { type: "image/jpeg" }), "dish.jpg");
const upRes = await owner.fetch("/api/upload", { method: "POST", body: form });
const up = await upRes.json();
check("upload 返回 url", typeof up.url === "string" && up.url.startsWith("/api/img/"), up);
if (typeof up.url === "string") {
  const imgRes = await owner.fetch(up.url);
  check("本家庭能取回图片", imgRes.ok && imgRes.headers.get("content-type")?.startsWith("image/"), { status: imgRes.status });
  const crossImg = await other.fetch(up.url);
  check("别的家庭取不到图片", crossImg.status === 404, { status: crossImg.status });
  const anonImg = await anon.fetch(up.url);
  check("未登录取不到图片", anonImg.status === 401, { status: anonImg.status });
}

const rename = await owner.action("updateMe", { name: "佳哥2" });
check("updateMe 改名", rename.data?.ok === true, rename);
const afterRename = await owner.action("getState");
const renamedDish = afterRename.data?.dishes?.find((d) => d.id === added.data?.id);
const renamedOrder = afterRename.data?.orders?.find((o) => o.id === ordered.data?.id);
const renamedMember = afterRename.data?.members?.find((m) => m.id === ownerId);
check("改名后菜谱署名跟着变", renamedDish?.owner === "佳哥2", renamedDish);
check("改名后点单署名跟着变", renamedOrder?.orderedBy === "佳哥2", renamedOrder);
check("改名后成员列表跟着变", renamedMember?.name === "佳哥2", renamedMember);
const tasteSave = await owner.action("updateMe", { name: "佳哥2", tasteNote: "不吃香菜，花生过敏" });
check("保存口味忌口", tasteSave.data?.ok === true, tasteSave);
const tasteState = await member.action("getState");
check("家人能看到口味忌口", tasteState.data?.members?.find((m) => m.id === ownerId)?.tasteNote === "不吃香菜，花生过敏", tasteState.data?.members);
const tasteClear = await owner.action("updateMe", { name: "佳哥2", tasteNote: "" });
const tasteCleared = await owner.action("getState");
check("清空口味忌口", tasteClear.data?.ok === true && tasteCleared.data?.user?.tasteNote === "", tasteCleared.data?.user);

const memberCannotRemove = await member.action("removeMember", { memberId: ownerId });
check("非家庭主不能移出成员", memberCannotRemove.status === 403, memberCannotRemove);

const regen = await owner.action("regenerateInvite");
check("家庭主换家庭码", regen.data?.ok === true && typeof regen.data?.inviteCode === "string" && regen.data.inviteCode !== inviteCode, regen);
const oldCodeNowBad = await new Client().post("/api/register", {
  username: `后来者${stamp}`,
  password: "secret000",
  name: "后来者",
  familyMode: "join",
  inviteCode,
});
check("旧家庭码失效", oldCodeNowBad.status === 400, oldCodeNowBad);

const memberDish = await member.action("addDish", { name: `冒烟成员菜${stamp}`, category: "荤菜", ingredients: "鸡蛋", steps: "炒。", minutes: 5, spice: 0, ownerId: memberId, owner: "卷哥" });
const memberDishOrder = await owner.action("placeOrder", { mealDate: "2026-12-16", meal: "晚餐", note: "", items: [{ dishId: memberDish.data?.id, dishName: `冒烟成员菜${stamp}`, qty: 1, note: "" }] });
const removed = await owner.action("removeMember", { memberId });
check("家庭主移出成员", removed.data?.ok === true, removed);
const removedMe = await member.me();
check("被移出成员的会话失效", removedMe.status === 401, removedMe);
const afterRemoveState = await owner.action("getState");
const keptDish = afterRemoveState.data?.dishes?.find((d) => d.id === memberDish.data?.id);
check("阶段四：成员移出后菜谱保留署名", keptDish?.owner === "卷哥" && keptDish?.ownerId === memberId, keptDish);
const releasedItem = afterRemoveState.data?.orders?.find((o) => o.id === memberDishOrder.data?.id)?.items?.[0];
check("阶段四：成员移出后待做转等接手", releasedItem?.declined === true && !releasedItem?.cook, releasedItem);
const reorderKept = await owner.action("placeOrder", { mealDate: "2026-12-16", meal: "晚餐", note: "", items: [{ dishId: memberDish.data?.id, dishName: `冒烟成员菜${stamp}`, qty: 1, note: "" }] });
const reorderState = await owner.action("getState");
const reorderItem = reorderState.data?.orders?.find((o) => o.id === reorderKept.data?.id)?.items?.[0];
check("阶段四：再点已离开成员的菜直接等接手", reorderItem?.declined === true, reorderItem);
await owner.action("deleteOrder", { id: memberDishOrder.data?.id });
await owner.action("deleteOrder", { id: reorderKept.data?.id });


const removedLogin = new Client();
const relog = await removedLogin.post("/api/login", { username: memberName, password: "secret456" });
check("被移出成员还能登录", relog.status === 200, relog);
const removedMe2 = await removedLogin.me();
check("被移出成员 family 为空", removedMe2.data?.family === null, removedMe2.data);
const removedState = await removedLogin.action("getState");
check("无家庭也能 getState（空数据）", removedState.status === 200 && removedState.data?.dishes?.length === 0, removedState);
const blocked = await removedLogin.action("addDish", { name: "偷加", category: "荤菜", minutes: 5, spice: 0 });
check("无家庭不能加菜", blocked.status === 400, blocked);
const legacyForm = new FormData();
legacyForm.append("file", new Blob([buf], { type: "image/jpeg" }), "legacy.jpg");
const legacyUp = await (await removedLogin.fetch("/api/upload", { method: "POST", body: legacyForm })).json();
check("无家庭上传得到无归属图片地址", typeof legacyUp.url === "string" && legacyUp.url.startsWith("/api/img/"), legacyUp);
if (typeof legacyUp.url === "string") {
  const unreferenced = await owner.fetch(legacyUp.url);
  check("阶段四：无归属图片未被本家庭菜谱引用时取不到", unreferenced.status === 404, { status: unreferenced.status });
  const legacyDish = await owner.action("addDish", {
    name: `测试旧图菜${stamp}`,
    category: "素菜",
    ingredients: "白菜",
    steps: "炒。",
    minutes: 5,
    spice: 0,
    ownerId,
    image: legacyUp.url,
  });
  check("旧图收进本家庭菜谱", legacyDish.data?.id > 0, legacyDish);
  const referenced = await owner.fetch(legacyUp.url);
  check("阶段四：无归属图片被本家庭菜谱引用后能取回", referenced.ok, { status: referenced.status });
  const legacyCross = await other.fetch(legacyUp.url);
  check("阶段四：无归属图片别的家庭仍取不到", legacyCross.status === 404, { status: legacyCross.status });
  await owner.action("deleteDish", { id: legacyDish.data?.id });
}
const ownerTakeName = await owner.action("updateMe", { name: "卷哥" });
check("成员移出后家庭主可改用该称呼", ownerTakeName.data?.ok === true, ownerTakeName);
const dupRejoin = await removedLogin.action("joinFamily", { code: regen.data?.inviteCode });
check("阶段四：重新加入时称呼重名 409", dupRejoin.status === 409, dupRejoin);
const ownerNameBack = await owner.action("updateMe", { name: "佳哥2" });
check("家庭主改回原称呼", ownerNameBack.data?.ok === true, ownerNameBack);
const rejoin = await removedLogin.action("joinFamily", { code: regen.data?.inviteCode });
check("新码重新加入家庭", rejoin.data?.ok === true, rejoin);

const legacyDish = await owner.action("addDish", {
  name: `测试历史菜${stamp}`,
  category: "素菜",
  ingredients: "青菜",
  steps: "炒。",
  minutes: 5,
  spice: 0,
  ownerId,
});
const legacyOrder = await owner.action("placeOrder", {
  mealDate: new Date().toISOString().slice(0, 10),
  meal: "晚餐",
  note: "",
  items: [{ dishId: legacyDish.data?.id, dishName: `测试历史菜${stamp}`, qty: 1, note: "", newDish: null }],
});
await owner.action("deleteDish", { id: legacyDish.data?.id });
const legacyState = await owner.action("getState");
const legacyItem = legacyState.data?.orders?.find((o) => o.id === legacyOrder.data?.id)?.items?.[0];
const collected = await owner.action("addDishes", {
  dishes: [{ name: `测试历史菜${stamp}`, category: "素菜", ingredients: "青菜", steps: "炒。", minutes: 5, spice: 0 }],
  ownerId,
  fromOrderItems: [{ itemId: legacyItem?.id, name: `测试历史菜${stamp}` }],
});
check("历史菜收进菜谱并回填旧订单", collected.data?.added?.length === 1 && collected.data?.linked === 1, collected);
const afterCollect = await owner.action("getState");
const collectedDish = afterCollect.data?.dishes?.find((d) => d.name === `测试历史菜${stamp}`);
const collectedItem = afterCollect.data?.orders?.find((o) => o.id === legacyOrder.data?.id)?.items?.[0];
check("旧订单关联到新菜谱且署名收菜人", collectedItem?.dishId === collectedDish?.id && collectedItem?.ownerId === ownerId, collectedItem);
await owner.action("deleteOrder", { id: legacyOrder.data?.id });
await owner.action("deleteDish", { id: collectedDish?.id });

const mergeKeep = await owner.action("addDish", { name: `测试合并留${stamp}`, category: "素菜", ingredients: "", steps: "", minutes: 0, spice: -1, ownerId });
const mergeDrop = await owner.action("addDish", { name: `测试合并去${stamp}`, category: "素菜", ingredients: "番茄、鸡蛋", steps: "先炒蛋。", minutes: 8, spice: 1, ownerId });
const mergeOrder = await owner.action("placeOrder", { mealDate: new Date().toISOString().slice(0, 10), meal: "晚餐", note: "", items: [{ dishId: mergeDrop.data?.id, dishName: `测试合并去${stamp}`, qty: 1, note: "" }] });
await owner.action("toggleFavorite", { id: mergeDrop.data?.id, favorite: true });
const merged = await owner.action("mergeDish", { keepId: mergeKeep.data?.id, dropId: mergeDrop.data?.id });
check("阶段四：历史重复菜合并成功", merged.data?.ok === true, merged);
const afterMerge = await owner.action("getState");
const mergedKeepDish = afterMerge.data?.dishes?.find((d) => d.id === mergeKeep.data?.id);
const mergedItem = afterMerge.data?.orders?.find((o) => o.id === mergeOrder.data?.id)?.items?.[0];
check("合并补齐做法收藏且点单改指保留菜", mergedKeepDish?.ingredients === "番茄、鸡蛋" && mergedKeepDish?.steps === "先炒蛋。" && mergedKeepDish?.favorite === true && mergedItem?.dishId === mergeKeep.data?.id && !afterMerge.data?.dishes?.some((d) => d.id === mergeDrop.data?.id), { mergedKeepDish, mergedItem });
const mergeOtherOwner = await owner.action("addDish", { name: `测试合并异主${stamp}`, category: "素菜", ingredients: "", steps: "", minutes: 0, spice: -1, ownerId: null });
const mergeRefused = await owner.action("mergeDish", { keepId: mergeKeep.data?.id, dropId: mergeOtherOwner.data?.id });
check("阶段四：不同人的菜不能合并 409", mergeRefused.status === 409, mergeRefused);
await owner.action("deleteOrder", { id: mergeOrder.data?.id });
await owner.action("deleteDish", { id: mergeKeep.data?.id });
await owner.action("deleteDish", { id: mergeOtherOwner.data?.id });

const otherFeedback = await other.post("/api/feedback", { title: "别家也来许愿", body: "试试行不行" });
check("别家账号许愿 403 只有站长家能用", otherFeedback.status === 403 && otherFeedback.data?.code === "need_site_family", otherFeedback);

const logout = await other.fetch("/api/logout", { method: "POST" });
check("登出成功", logout.status === 200 && other.cookie === "", { cookie: other.cookie });
const afterLogout = await other.action("getState");
check("登出后接口 401", afterLogout.status === 401, afterLogout);

const feedback = await owner.post("/api/feedback", { title: "", body: "" });
if (expectSharedAi) {
  check("站长家许愿空内容 400", feedback.status === 400, feedback);
} else {
  check("非站长家许愿 403", feedback.status === 403 && feedback.data?.code === "need_site_family", feedback);
}

const cleanup = await owner.action("deleteOrder", { id: ordered.data?.id });
check("deleteOrder", cleanup.data?.ok === true, cleanup);
const cleanup2 = await owner.action("deleteDish", { id: added.data?.id });
check("deleteDish", cleanup2.data?.ok === true, cleanup2);
const cleanup3 = await owner.action("deleteDish", { id: unowned.data?.id });
check("deleteDish 未署名菜", cleanup3.data?.ok === true, cleanup3);

console.log(failed === 0 ? "\n全部通过" : `\n${failed} 项失败`);
process.exit(failed === 0 ? 0 : 1);

import { RECIPE_LIBRARY, type CatalogDish } from "./catalog";

export type Category = CatalogDish["category"];

export type QuickDish = {
  name: string;
  category: Category;
  ingredients: string;
  steps: string;
  minutes: number;
  spice: number;
  fromLibrary: boolean;
};

export function normalizeName(raw: string): string {
  return raw
    .replace(/[\s·・\-—_()（）【】\[\]「」『』"'“”‘’、，,。.！!？?：:；;]/g, "")
    .trim();
}

const INDEX: { recipe: CatalogDish; key: string }[] = RECIPE_LIBRARY.flatMap((recipe) =>
  [recipe.name, ...(recipe.aliases ?? [])].map((k) => ({ recipe, key: normalizeName(k) })),
);
const NOT_A_MODIFIER = /汤|面|饭|饼|丝|粥|锅|煲|羹|粉/;

export function matchRecipe(raw: string): { recipe: CatalogDish; exact: boolean } | null {
  const name = normalizeName(raw);
  if (!name) return null;
  for (const entry of INDEX) {
    if (entry.key === name) return { recipe: entry.recipe, exact: true };
  }
  let best: { recipe: CatalogDish; key: string } | null = null;
  for (const entry of INDEX) {
    if (!name.includes(entry.key)) continue;
    const rest = name.replace(entry.key, "");
    if (NOT_A_MODIFIER.test(rest)) continue;
    if (!best || entry.key.length > best.key.length) best = entry;
  }
  return best ? { recipe: best.recipe, exact: false } : null;
}

export function suggestRecipes(raw: string, limit = 4): CatalogDish[] {
  const q = normalizeName(raw);
  if (!q) return [];
  const hits = INDEX.filter((e) => e.key.includes(q));
  hits.sort((a, b) => {
    const rank = (key: string) => (key === q ? 0 : key.startsWith(q) ? 1 : 2);
    return rank(a.key) - rank(b.key) || a.key.length - b.key.length;
  });
  const out: CatalogDish[] = [];
  for (const hit of hits) {
    if (!out.includes(hit.recipe)) out.push(hit.recipe);
    if (out.length >= limit) break;
  }
  return out;
}

export function parseQuickAdd(input: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of input.split(/[\n\r、，,;；/|]+/)) {
    const name = part
      .replace(/^\s*\d+\s*[.、)．]\s*/, "")
      .replace(/^[-*•·]\s*/, "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 30);
    const key = normalizeName(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= 200) break;
  }
  return out;
}

const SOUP = /汤|羹/;
const STAPLE = /饭|面|粉|粥|饺|馄饨|云吞|抄手|包|饼|馒头|花卷|年糕|米线/;
const COLD = /凉拌|凉菜|拌|卤|口水|沙拉|拍|醋泡|白切|白斩/;
const VEG = /菜|豆腐|豆干|豆皮|腐竹|茄|瓜|菇|笋|藕|菌|薯|萝卜|土豆|山药|木耳|海带|番茄|西红柿|菠菜|生菜|白菜|芹|韭|葱|蒜|椒|花菜|菜花|百合|莴笋|豆芽|荷兰豆|金针|粉条|粉丝/;
const MEAT = /肉|鸡|鸭|鱼|虾|蟹|牛|羊|猪|排骨|翅|腿|蛋|肠|肚|肝|蹄|丸|贝|蛤|肉末|火腿|培根|腊/;
const DRINK = /饮料|饮品|果汁|奶茶|豆浆|咖啡|酸梅汤|柠檬水|柠檬茶|蜂蜜水|汽水|橙汁|西瓜汁|椰汁|雪碧|可乐|红茶|绿茶|花茶/;
const DESSERT = /甜品|甜点|蛋糕|布丁|双皮奶|奶昔|糖水|西米露|杨枝甘露|银耳|龟苓膏|绿豆沙|红豆沙|糍粑|拔丝|蛋挞|冰淇淋|雪糕|慕斯|泡芙|汤圆|元宵|八宝粥|桃胶/;
const POT = /火锅|焖锅|干锅|锅物|部队锅|羊蝎子|锅底/;
const SNACK = /小吃|肉夹馍|凉皮|烤冷面|煎饼果子|手抓饼|灌饼|臭豆腐|炸串|关东煮|鸡米花|驴打滚|鸡蛋仔/;

export function guessCategory(name: string): Category {
  if (DRINK.test(name) && !MEAT.test(name)) return "饮料";
  if (DESSERT.test(name)) return "甜品";
  if (POT.test(name)) return "锅物";
  if (SNACK.test(name)) return "小吃";
  if (STAPLE.test(name)) return "主食";
  if (SOUP.test(name)) return "汤";
  if (COLD.test(name)) return "凉菜";
  if (VEG.test(name) && !MEAT.test(name)) return "素菜";
  return "荤菜";
}

export function dishKey(raw: string): string {
  const hit = matchRecipe(raw);
  return normalizeName(hit?.exact ? hit.recipe.name : raw);
}

export function quickDish(raw: string): QuickDish {
  const name = raw.trim().slice(0, 30);
  const hit = matchRecipe(name);
  return {
    name,
    category: hit ? hit.recipe.category : guessCategory(name),
    ingredients: "",
    steps: "",
    minutes: 0,
    spice: -1,
    fromLibrary: Boolean(hit),
  };
}

const base = import.meta.env.BASE_URL;

export const DISH_IMAGES: Record<string, string> = {
  "红烧肉": `${base}dishes/dish-01.jpg`,
  "番茄炒蛋": `${base}dishes/dish-02.jpg`,
  "可乐鸡翅": `${base}dishes/dish-03.jpg`,
  "青椒肉丝": `${base}dishes/dish-04.jpg`,
  "麻婆豆腐": `${base}dishes/dish-05.jpg`,
  "糖醋排骨": `${base}dishes/dish-06.jpg`,
  "宫保鸡丁": `${base}dishes/dish-07.jpg`,
  "清蒸鲈鱼": `${base}dishes/dish-08.jpg`,
  "蒜蓉虾": `${base}dishes/dish-09.jpg`,
  "回锅肉": `${base}dishes/dish-10.jpg`,
  "土豆丝": `${base}dishes/dish-11.jpg`,
  "手撕包菜": `${base}dishes/dish-12.jpg`,
  "蒜蓉西兰花": `${base}dishes/dish-13.jpg`,
  "地三鲜": `${base}dishes/dish-14.jpg`,
  "干煸四季豆": `${base}dishes/dish-15.jpg`,
  "蚝油生菜": `${base}dishes/dish-16.jpg`,
  "番茄蛋汤": `${base}dishes/dish-17.jpg`,
  "玉米排骨汤": `${base}dishes/dish-18.jpg`,
  "紫菜蛋花汤": `${base}dishes/dish-19.jpg`,
  "冬瓜丸子汤": `${base}dishes/dish-20.jpg`,
  "蛋炒饭": `${base}dishes/dish-21.jpg`,
  "葱油拌面": `${base}dishes/dish-22.jpg`,
  "饺子": `${base}dishes/dish-23.jpg`,
  "凉拌黄瓜": `${base}dishes/dish-24.jpg`,
  "皮蛋豆腐": `${base}dishes/dish-25.jpg`,
  "口水鸡": `${base}dishes/dish-26.jpg`,
};

const ICON_RULES: [RegExp, string][] = [
  [/咖喱/, "🍛"],
  [/寿司|刺身/, "🍣"],
  [/披萨|比萨/, "🍕"],
  [/汉堡/, "🍔"],
  [/面|粉|米线/, "🍜"],
  [/饺|馄饨|云吞|抄手|包子|烧麦/, "🥟"],
  [/炒饭|盖饭|米饭|饭/, "🍚"],
  [/粥/, "🥣"],
  [/火锅|焖锅|部队锅|锅物|锅底/, "🍲"],
  [/肉夹馍|凉皮|烤冷面|煎饼果子|手抓饼|灌饼|臭豆腐|炸串|关东煮|鸡米花|驴打滚|鸡蛋仔|小吃/, "🍢"],
  [/蛋糕|布丁|双皮奶|奶昔|慕斯|泡芙|蛋挞|甜品|甜点|西米露|杨枝甘露|冰淇淋|雪糕|糍粑|拔丝|银耳/, "🍰"],
  [/果汁|奶茶|咖啡|豆浆|汽水|饮料|饮品|酸梅汤|柠檬水|柠檬茶|蜂蜜水/, "🥤"],
  [/汤|羹|煲/, "🍲"],
  [/饼/, "🥞"],
  [/凉拌|沙拉|拍黄瓜/, "🥗"],
  [/虾|蟹|龙虾|螃蟹/, "🦐"],
  [/鱼|贝|蛤|鱿鱼|海鲜/, "🐟"],
  [/鸡|鸭|鹅|翅|腿/, "🍗"],
  [/牛|羊|猪|排骨|肉|蹄|肚|肝/, "🥩"],
  [/蛋/, "🍳"],
  [/菜|豆腐|豆干|腐竹|茄|瓜|菇|笋|藕|菌|薯|萝卜|土豆|山药|木耳|海带|番茄|西红柿|菠菜|生菜|白菜|芹|韭|葱|蒜|椒|花菜|西蓝花|西兰花|百合|莴笋|豆芽/, "🥬"],
  [/火锅|锅/, "🍲"],
];

export function dishIcon(name: string, category?: string): string {
  for (const [rule, icon] of ICON_RULES) {
    if (rule.test(name)) return icon;
  }
  switch (category) {
    case "荤菜":
      return "🥩";
    case "素菜":
      return "🥬";
    case "汤":
      return "🍲";
    case "主食":
      return "🍚";
    case "凉菜":
      return "🥗";
    case "甜品":
      return "🍰";
    case "饮料":
      return "🥤";
    case "锅物":
      return "🍲";
    case "小吃":
      return "🍢";
    default:
      return "🍽";
  }
}

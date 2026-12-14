// 菜品照片：按菜名查，图在 assets/dishes 下（来源见 DATA-PLAN.md）。
// 没照片时先试着借图（菜名包含有图的菜），再按关键词给图标，最后才回落分类色块大字。

import img01 from "./assets/dishes/dish-01.jpg";
import img02 from "./assets/dishes/dish-02.jpg";
import img03 from "./assets/dishes/dish-03.jpg";
import img04 from "./assets/dishes/dish-04.jpg";
import img05 from "./assets/dishes/dish-05.jpg";
import img06 from "./assets/dishes/dish-06.jpg";
import img07 from "./assets/dishes/dish-07.jpg";
import img08 from "./assets/dishes/dish-08.jpg";
import img09 from "./assets/dishes/dish-09.jpg";
import img10 from "./assets/dishes/dish-10.jpg";
import img11 from "./assets/dishes/dish-11.jpg";
import img12 from "./assets/dishes/dish-12.jpg";
import img13 from "./assets/dishes/dish-13.jpg";
import img14 from "./assets/dishes/dish-14.jpg";
import img15 from "./assets/dishes/dish-15.jpg";
import img16 from "./assets/dishes/dish-16.jpg";
import img17 from "./assets/dishes/dish-17.jpg";
import img18 from "./assets/dishes/dish-18.jpg";
import img19 from "./assets/dishes/dish-19.jpg";
import img20 from "./assets/dishes/dish-20.jpg";
import img21 from "./assets/dishes/dish-21.jpg";
import img22 from "./assets/dishes/dish-22.jpg";
import img23 from "./assets/dishes/dish-23.jpg";
import img24 from "./assets/dishes/dish-24.jpg";
import img25 from "./assets/dishes/dish-25.jpg";
import img26 from "./assets/dishes/dish-26.jpg";

export const DISH_IMAGES: Record<string, string> = {
  "红烧肉": img01,
  "番茄炒蛋": img02,
  "可乐鸡翅": img03,
  "青椒肉丝": img04,
  "麻婆豆腐": img05,
  "糖醋排骨": img06,
  "宫保鸡丁": img07,
  "清蒸鲈鱼": img08,
  "蒜蓉虾": img09,
  "回锅肉": img10,
  "土豆丝": img11,
  "手撕包菜": img12,
  "蒜蓉西兰花": img13,
  "地三鲜": img14,
  "干煸四季豆": img15,
  "蚝油生菜": img16,
  "番茄蛋汤": img17,
  "玉米排骨汤": img18,
  "紫菜蛋花汤": img19,
  "冬瓜丸子汤": img20,
  "蛋炒饭": img21,
  "葱油拌面": img22,
  "饺子": img23,
  "凉拌黄瓜": img24,
  "皮蛋豆腐": img25,
  "口水鸡": img26,
};

/* 借图：自家菜名里带了某道有图的菜（如「外婆秘制红烧肉」带「红烧肉」），
   就借那道菜的成品图；取最长匹配，别被短名抢了。没有可借的返回 undefined。 */
export function dishImageFor(name: string): string | undefined {
  const direct = DISH_IMAGES[name];
  if (direct) return direct;
  let best: string | undefined;
  let bestLen = 0;
  for (const [n, img] of Object.entries(DISH_IMAGES)) {
    if (n.length > bestLen && name.includes(n)) {
      best = img;
      bestLen = n.length;
    }
  }
  return best;
}

/* 没图时按菜名关键词给个图标，比光秃秃一个首字强；顺序有讲究，先具体的先匹配 */
const EMOJI_RULES: [RegExp, string][] = [
  [/咖喱/, "🍛"],
  [/佛跳墙/, "🍲"],
  [/饺/, "🥟"],
  [/面/, "🍜"],
  [/汤|羹/, "🍲"],
  [/粥/, "🥣"],
  [/饭/, "🍚"],
  [/鱼/, "🐟"],
  [/虾/, "🦐"],
  [/蟹/, "🦀"],
  [/蛋/, "🍳"],
  [/鸡/, "🍗"],
  [/鸭/, "🦆"],
  [/排骨|里脊|牛肉|羊肉|猪肉|肉/, "🍖"],
  [/黄瓜/, "🥒"],
  [/茄子/, "🍆"],
  [/土豆/, "🥔"],
  [/玉米/, "🌽"],
  [/番茄|西红柿/, "🍅"],
  [/辣椒|尖椒|青椒/, "🌶️"],
  [/蘑菇|香菇|菌菇/, "🍄"],
  [/胡萝卜|萝卜/, "🥕"],
  [/饼/, "🫓"],
  [/沙拉/, "🥗"],
  [/菠菜|生菜|白菜|油菜|空心菜|菜心|娃娃菜|包菜|韭菜|芹菜/, "🥬"],
];

export function dishEmojiFor(name: string): string | null {
  for (const [re, emoji] of EMOJI_RULES) {
    if (re.test(name)) return emoji;
  }
  return null;
}

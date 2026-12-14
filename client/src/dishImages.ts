// 菜品照片：内置的 26 道推荐菜，按菜名查 public/dishes 下的静态图。
// 自家新加的菜没照片时，界面回落到分类色块大字，不拿别的菜的图冒充；
// 用户自己上传的图存在菜品记录的 image 字段里，界面优先用它。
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

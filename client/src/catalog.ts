// 家常推荐目录：只是建议，点选下单或加入菜谱后才进我家菜谱。
export type CatalogDish = {
  name: string;
  category: "荤菜" | "素菜" | "汤" | "主食" | "凉菜";
  ingredients: string;
  steps: string;
  minutes: number;
  spice: number;
};

export const CATALOG: CatalogDish[] = [
  { name: "红烧肉", category: "荤菜", ingredients: "五花肉、冰糖、生抽、老抽、料酒、姜、葱", steps: "五花肉切块焯水。\n小火炒糖色，下肉上色。\n加生抽老抽料酒和热水，小火炖40分钟。\n大火收汁。", minutes: 55, spice: 0 },
  { name: "番茄炒蛋", category: "荤菜", ingredients: "番茄、鸡蛋、葱、糖", steps: "鸡蛋打散，热油炒成块盛出。\n番茄切块炒出汁，加一点糖。\n倒回鸡蛋，翻匀出锅。", minutes: 10, spice: 0 },
  { name: "可乐鸡翅", category: "荤菜", ingredients: "鸡翅、可乐、生抽、姜", steps: "鸡翅划刀焯水。\n煎到两面金黄。\n倒可乐和生抽，炖15分钟收汁。", minutes: 25, spice: 0 },
  { name: "青椒肉丝", category: "荤菜", ingredients: "猪里脊、青椒、蒜、生抽、淀粉", steps: "肉丝加生抽淀粉抓匀。\n热油滑炒肉丝盛出。\n青椒蒜爆香，倒回肉丝翻匀。", minutes: 15, spice: 1 },
  { name: "麻婆豆腐", category: "荤菜", ingredients: "嫩豆腐、牛肉末、豆瓣酱、花椒粉、葱", steps: "豆腐切块，盐水焯一下。\n肉末豆瓣酱炒出红油。\n加水下豆腐炖5分钟，勾芡撒花椒粉。", minutes: 20, spice: 3 },
  { name: "糖醋排骨", category: "荤菜", ingredients: "排骨、冰糖、醋、生抽、料酒", steps: "排骨焯水。\n炒糖色下排骨上色。\n加醋生抽热水炖30分钟，收汁。", minutes: 45, spice: 0 },
  { name: "宫保鸡丁", category: "荤菜", ingredients: "鸡腿肉、花生米、干辣椒、花椒、葱姜蒜", steps: "鸡丁腌好滑炒盛出。\n干辣椒花椒爆香。\n倒回鸡丁，淋糖醋汁，撒花生。", minutes: 20, spice: 2 },
  { name: "清蒸鲈鱼", category: "荤菜", ingredients: "鲈鱼、姜、葱、蒸鱼豉油、料酒", steps: "鱼身划刀，塞姜葱，淋料酒。\n水开蒸8分钟，关火焖2分钟。\n倒掉腥水，铺葱丝浇热油和豉油。", minutes: 15, spice: 0 },
  { name: "蒜蓉虾", category: "荤菜", ingredients: "虾、蒜、粉丝、生抽、葱", steps: "虾开背去线，粉丝泡软垫底。\n蒜蓉炒香铺虾上。\n蒸6分钟，浇生抽撒葱。", minutes: 20, spice: 0 },
  { name: "回锅肉", category: "荤菜", ingredients: "五花肉、蒜苗、豆瓣酱、甜面酱", steps: "五花肉煮熟切薄片。\n下锅煸出油，卷边最好。\n豆瓣酱炒红，蒜苗下锅翻匀。", minutes: 30, spice: 2 },
  { name: "土豆丝", category: "素菜", ingredients: "土豆、干辣椒、醋、蒜", steps: "土豆切丝泡水去淀粉。\n蒜和干辣椒爆香。\n大火快炒，沿锅边淋醋。", minutes: 12, spice: 1 },
  { name: "手撕包菜", category: "素菜", ingredients: "包菜、干辣椒、蒜、生抽、醋", steps: "包菜手撕大片。\n干辣椒蒜爆香。\n大火炒软，淋生抽和醋。", minutes: 10, spice: 2 },
  { name: "蒜蓉西兰花", category: "素菜", ingredients: "西兰花、蒜、盐", steps: "西兰花掰小朵焯水1分钟。\n蒜蓉爆香。\n下西兰花快炒加盐。", minutes: 10, spice: 0 },
  { name: "地三鲜", category: "素菜", ingredients: "土豆、茄子、青椒、蒜、生抽、糖", steps: "土豆茄子切块，煎或炸到金黄。\n蒜爆香，调生抽糖水汁。\n全部下锅裹匀收汁。", minutes: 25, spice: 0 },
  { name: "干煸四季豆", category: "素菜", ingredients: "四季豆、干辣椒、花椒、蒜、肉末", steps: "四季豆干煸到起皱盛出。\n肉末干辣椒花椒炒香。\n倒回四季豆翻匀。", minutes: 18, spice: 2 },
  { name: "蚝油生菜", category: "素菜", ingredients: "生菜、蒜、蚝油、生抽", steps: "生菜焯水10秒摆盘。\n蒜蓉蚝油生抽加水熬汁。\n浇在生菜上。", minutes: 8, spice: 0 },
  { name: "番茄蛋汤", category: "汤", ingredients: "番茄、鸡蛋、葱、香油", steps: "番茄切块炒出汁，加水烧开。\n蛋液慢慢淋入成蛋花。\n加盐，撒葱滴香油。", minutes: 10, spice: 0 },
  { name: "玉米排骨汤", category: "汤", ingredients: "排骨、玉米、胡萝卜、姜", steps: "排骨焯水。\n加水姜片炖40分钟。\n下玉米胡萝卜再炖20分钟，加盐。", minutes: 70, spice: 0 },
  { name: "紫菜蛋花汤", category: "汤", ingredients: "紫菜、鸡蛋、虾皮、葱、香油", steps: "水烧开下紫菜虾皮。\n淋蛋液成花。\n加盐撒葱滴香油。", minutes: 8, spice: 0 },
  { name: "冬瓜丸子汤", category: "汤", ingredients: "冬瓜、猪肉末、姜、葱、淀粉", steps: "肉末加姜末淀粉搅上劲。\n水开挤丸子下锅。\n下冬瓜煮软，加盐撒葱。", minutes: 25, spice: 0 },
  { name: "蛋炒饭", category: "主食", ingredients: "隔夜米饭、鸡蛋、葱、火腿", steps: "鸡蛋炒散盛出。\n米饭下锅炒散炒热。\n倒回鸡蛋火腿，加盐撒葱。", minutes: 10, spice: 0 },
  { name: "葱油拌面", category: "主食", ingredients: "面条、小葱、生抽、老抽、糖", steps: "葱段小火炸到焦黄。\n加生抽老抽糖熬成葱油。\n面条煮好拌匀。", minutes: 15, spice: 0 },
  { name: "饺子", category: "主食", ingredients: "饺子皮、猪肉末、白菜、姜、葱", steps: "白菜切碎挤水，拌肉末姜葱。\n包好下锅，水开点三次凉水。\n浮起捞出，配醋。", minutes: 50, spice: 0 },
  { name: "凉拌黄瓜", category: "凉菜", ingredients: "黄瓜、蒜、醋、生抽、香油、辣椒油", steps: "黄瓜拍碎切段。\n蒜末醋生抽香油调汁。\n浇上拌匀，爱辣加辣椒油。", minutes: 8, spice: 1 },
  { name: "皮蛋豆腐", category: "凉菜", ingredients: "皮蛋、内酯豆腐、葱、生抽、香油、醋", steps: "豆腐扣盘，皮蛋切瓣摆上。\n生抽醋香油调汁浇上。\n撒葱花。", minutes: 8, spice: 0 },
  { name: "口水鸡", category: "凉菜", ingredients: "鸡腿、花生碎、辣椒油、花椒粉、蒜、葱", steps: "鸡腿煮熟过冰水切块。\n辣椒油花椒粉蒜末生抽调汁。\n浇上撒花生葱花。", minutes: 30, spice: 3 },
];

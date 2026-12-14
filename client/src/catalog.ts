// 家常推荐目录：只是建议，点选下单或加入菜谱后才进我家菜谱。
// 前 26 道是精选（带真实成品图，见 dishImages.ts），点菜页默认只摆精选；
// 选了具体分类或搜菜名/食材时，整个 101 道的库都能翻到。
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
  /* ---- 扩展库（第 27 道起）：没有逐道配图，无图时按菜名给图标 ---- */
  { name: "糖醋里脊", category: "荤菜", ingredients: "里脊肉、番茄酱、糖、醋、淀粉", steps: "里脊切条腌10分钟。\n裹淀粉炸到金黄捞出。\n番茄酱加糖和醋熬汁，倒肉裹匀。", minutes: 25, spice: 0 },
  { name: "鱼香肉丝", category: "荤菜", ingredients: "猪里脊、木耳、胡萝卜、笋丝、泡椒", steps: "肉丝腌好滑炒盛出。\n泡椒豆瓣酱炒香，下配菜。\n倒回肉丝，淋鱼香汁收汁。", minutes: 20, spice: 2 },
  { name: "水煮鱼", category: "荤菜", ingredients: "草鱼片、豆芽、干辣椒、花椒", steps: "鱼片加淀粉蛋清上浆，烫熟捞出。\n豆芽焯熟垫底，鱼片铺上。\n热油浇干辣椒花椒。", minutes: 30, spice: 3 },
  { name: "水煮肉片", category: "荤菜", ingredients: "猪里脊、豆芽、干辣椒、花椒、豆瓣酱", steps: "肉片上浆烫熟。\n豆芽垫底，肉片连汤倒上。\n热油浇辣椒花椒。", minutes: 25, spice: 3 },
  { name: "酸菜鱼", category: "荤菜", ingredients: "草鱼片、酸菜、泡椒、姜", steps: "酸菜炒香，加水烧开。\n鱼片一片片下锅，煮熟连汤倒出。\n浇一勺热油。", minutes: 30, spice: 2 },
  { name: "红烧排骨", category: "荤菜", ingredients: "排骨、冰糖、生抽、姜、葱", steps: "排骨焯水。\n炒糖色下排骨上色。\n加热水炖35分钟，大火收汁。", minutes: 50, spice: 0 },
  { name: "蒜苔炒肉", category: "荤菜", ingredients: "蒜苔、猪肉、生抽、蒜", steps: "蒜苔切段，焯水半分钟。\n肉片炒香。\n蒜苔下锅，淋生抽翻匀。", minutes: 15, spice: 0 },
  { name: "京酱肉丝", category: "荤菜", ingredients: "猪里脊、甜面酱、大葱、糖", steps: "肉丝滑炒盛出。\n甜面酱加糖和水炒成酱。\n肉丝回锅裹匀，配葱丝。", minutes: 18, spice: 0 },
  { name: "辣子鸡", category: "荤菜", ingredients: "鸡腿肉、干辣椒、花椒、芝麻", steps: "鸡丁腌好，炸到酥脆。\n干辣椒花椒小火炒香。\n鸡丁回锅，撒芝麻。", minutes: 30, spice: 3 },
  { name: "黄焖鸡", category: "荤菜", ingredients: "鸡腿、香菇、青椒、冰糖、姜", steps: "鸡块焯水，炒糖色上色。\n加香菇和热水炖20分钟。\n下青椒，大火收汁。", minutes: 35, spice: 1 },
  { name: "板栗烧鸡", category: "荤菜", ingredients: "鸡腿、板栗、生抽、冰糖、姜", steps: "鸡块炒到上色。\n加板栗和热水炖25分钟。\n收汁出锅。", minutes: 40, spice: 0 },
  { name: "啤酒鸭", category: "荤菜", ingredients: "鸭肉、啤酒、姜、干辣椒、生抽", steps: "鸭块下锅煸干水气。\n倒一罐啤酒，加生抽姜片。\n炖30分钟收汁。", minutes: 45, spice: 1 },
  { name: "梅菜扣肉", category: "荤菜", ingredients: "五花肉、梅干菜、生抽、冰糖", steps: "五花肉煮熟，抹生抽切片。\n梅菜泡开炒香，垫在肉下。\n上锅蒸40分钟，倒扣装盘。", minutes: 70, spice: 0 },
  { name: "小炒黄牛肉", category: "荤菜", ingredients: "黄牛肉、香菜、泡椒、小米辣", steps: "牛肉大火爆炒到变色盛出。\n泡椒小米辣炒香。\n牛肉回锅，撒香菜出锅。", minutes: 15, spice: 3 },
  { name: "孜然羊肉", category: "荤菜", ingredients: "羊肉、孜然、洋葱、香菜、辣椒面", steps: "羊肉滑炒到干香。\n下孜然和辣椒面炒匀。\n洋葱香菜下锅翻两下出锅。", minutes: 18, spice: 2 },
  { name: "葱爆羊肉", category: "荤菜", ingredients: "羊肉、大葱、生抽、料酒", steps: "羊肉大火快炒变色。\n大葱下锅爆香。\n淋生抽，马上出锅。", minutes: 12, spice: 0 },
  { name: "红烧带鱼", category: "荤菜", ingredients: "带鱼、姜、蒜、生抽、料酒", steps: "带鱼裹薄粉，煎到两面黄。\n加姜蒜、生抽和热水焖10分钟。\n收汁出锅。", minutes: 25, spice: 0 },
  { name: "油焖大虾", category: "荤菜", ingredients: "大虾、番茄酱、姜、葱、糖", steps: "虾剪须开背。\n下锅煎出虾油，加番茄酱和糖。\n焖5分钟收汁。", minutes: 18, spice: 0 },
  { name: "白灼虾", category: "荤菜", ingredients: "虾、姜、葱、生抽", steps: "水开放姜葱，下虾。\n虾身变弯就捞出。\n蘸生抽吃。", minutes: 10, spice: 0 },
  { name: "香辣蟹", category: "荤菜", ingredients: "螃蟹、干辣椒、花椒、姜、蒜", steps: "蟹切块，裹粉炸到壳红。\n干辣椒花椒姜蒜炒香。\n蟹回锅翻匀。", minutes: 30, spice: 3 },
  { name: "肉末茄子", category: "荤菜", ingredients: "茄子、肉末、豆瓣酱、蒜", steps: "茄子切条煎软。\n肉末豆瓣酱炒出红油。\n茄子回锅焖5分钟。", minutes: 20, spice: 2 },
  { name: "麻辣香锅", category: "荤菜", ingredients: "午餐肉、莲藕、土豆、虾、干辣椒、花椒", steps: "荤素料分别焯熟。\n香锅底料和干辣椒炒香。\n全部回锅翻匀，撒芝麻。", minutes: 35, spice: 3 },
  { name: "干锅花菜", category: "荤菜", ingredients: "花菜、五花肉、干辣椒、蒜", steps: "花菜焯水半分钟。\n五花肉煸出油。\n花菜干辣椒下锅，干炒到焦边。", minutes: 18, spice: 2 },
  { name: "韭菜炒蛋", category: "荤菜", ingredients: "韭菜、鸡蛋、盐", steps: "鸡蛋炒成块盛出。\n韭菜大火快炒。\n倒回鸡蛋，加盐合匀。", minutes: 10, spice: 0 },
  { name: "木须肉", category: "荤菜", ingredients: "猪肉、鸡蛋、木耳、黄瓜", steps: "鸡蛋炒块，肉片滑炒。\n木耳黄瓜炒香。\n全部合锅调味翻匀。", minutes: 18, spice: 0 },
  { name: "蚂蚁上树", category: "荤菜", ingredients: "粉丝、肉末、豆瓣酱、葱", steps: "粉丝温水泡软。\n肉末豆瓣酱炒香，加水烧开。\n下粉丝，小火吸干汤汁。", minutes: 18, spice: 2 },
  { name: "番茄炖牛腩", category: "荤菜", ingredients: "牛腩、番茄、土豆、姜", steps: "牛腩焯水，加姜炖40分钟。\n番茄炒出汁倒进锅。\n下土豆再炖20分钟。", minutes: 80, spice: 0 },
  { name: "蒜香排骨", category: "荤菜", ingredients: "排骨、蒜、生抽、淀粉", steps: "排骨腌20分钟。\n炸到金黄捞出。\n蒜末炒香，排骨回锅翻匀。", minutes: 35, spice: 1 },
  { name: "鱼香茄子", category: "素菜", ingredients: "茄子、蒜、泡椒、生抽、糖、醋", steps: "茄子切条煎软。\n泡椒蒜末炒香。\n茄子回锅，淋鱼香汁收汁。", minutes: 20, spice: 2 },
  { name: "虎皮青椒", category: "素菜", ingredients: "青椒、蒜、生抽、醋", steps: "青椒不放油，干煸出虎皮。\n蒜末生抽醋调汁。\n淋上焖1分钟。", minutes: 12, spice: 2 },
  { name: "醋溜白菜", category: "素菜", ingredients: "白菜、干辣椒、醋、蒜", steps: "白菜帮斜刀切片。\n干辣椒蒜爆香。\n大火快炒，沿锅边淋醋。", minutes: 10, spice: 1 },
  { name: "香菇油菜", category: "素菜", ingredients: "油菜、香菇、蒜、蚝油", steps: "香菇切片炒香。\n油菜焯水摆盘。\n蚝油加水熬汁浇上。", minutes: 12, spice: 0 },
  { name: "山药炒木耳", category: "素菜", ingredients: "山药、木耳、胡萝卜", steps: "山药切片泡水防氧化。\n木耳胡萝卜焯一下。\n三样一起快炒，加盐。", minutes: 12, spice: 0 },
  { name: "荷塘小炒", category: "素菜", ingredients: "莲藕、荷兰豆、木耳、胡萝卜", steps: "全部切片焯水。\n蒜爆香。\n大火快炒，加盐出锅。", minutes: 15, spice: 0 },
  { name: "拔丝地瓜", category: "素菜", ingredients: "红薯、白糖", steps: "红薯切块，炸到金黄。\n白糖小火熬成糖浆。\n倒红薯快速裹匀，趁热上桌。", minutes: 25, spice: 0 },
  { name: "松仁玉米", category: "素菜", ingredients: "玉米粒、松仁、胡萝卜、青豆", steps: "玉米粒胡萝卜丁焯水。\n下锅快炒，薄芡收汁。\n撒松仁。", minutes: 12, spice: 0 },
  { name: "上汤娃娃菜", category: "素菜", ingredients: "娃娃菜、皮蛋、火腿、蒜", steps: "皮蛋火腿切丁，蒜爆香。\n加水烧开成汤。\n下娃娃菜煮软，加盐。", minutes: 15, spice: 0 },
  { name: "蒜蓉粉丝娃娃菜", category: "素菜", ingredients: "娃娃菜、粉丝、蒜、生抽", steps: "粉丝泡软垫底，娃娃菜切条铺上。\n蒜蓉炒香加生抽，浇匀。\n蒸10分钟。", minutes: 18, spice: 0 },
  { name: "红烧茄子", category: "素菜", ingredients: "茄子、蒜、生抽、糖、老抽", steps: "茄子切滚刀，煎到软黄。\n生抽糖老抽加水调汁。\n下锅焖5分钟收汁。", minutes: 18, spice: 0 },
  { name: "家常豆腐", category: "素菜", ingredients: "老豆腐、木耳、青椒、豆瓣酱", steps: "豆腐切块，煎到两面黄。\n豆瓣酱炒香，下木耳青椒。\n豆腐回锅焖3分钟。", minutes: 18, spice: 1 },
  { name: "干煸藕丝", category: "素菜", ingredients: "莲藕、干辣椒、花椒、蒜", steps: "藕切丝泡水，沥干。\n下锅干煸到焦香。\n辣椒花椒炒匀。", minutes: 15, spice: 2 },
  { name: "腐竹炒木耳", category: "素菜", ingredients: "腐竹、木耳、胡萝卜、蒜", steps: "腐竹泡软切段。\n蒜爆香，三样下锅。\n快炒加盐。", minutes: 15, spice: 0 },
  { name: "尖椒干豆腐", category: "素菜", ingredients: "干豆腐、尖椒、蒜", steps: "干豆腐切条，焯水去豆腥。\n尖椒蒜炒香。\n合锅翻炒，薄芡收汁。", minutes: 12, spice: 2 },
  { name: "油焖春笋", category: "素菜", ingredients: "春笋、生抽、糖、老抽", steps: "笋切段焯水。\n多油煸炒。\n加生抽糖焖5分钟收汁。", minutes: 20, spice: 0 },
  { name: "蚝油菜心", category: "素菜", ingredients: "菜心、蚝油、蒜", steps: "菜心焯水摆盘。\n蚝油蒜末加水熬汁。\n浇上。", minutes: 8, spice: 0 },
  { name: "蒜蓉空心菜", category: "素菜", ingredients: "空心菜、蒜、盐", steps: "空心菜切段，梗叶分开。\n蒜爆香，先下梗后下叶。\n大火快炒加盐。", minutes: 8, spice: 0 },
  { name: "白菜炖豆腐", category: "汤", ingredients: "白菜、豆腐、粉条", steps: "白菜炒软，加水烧开。\n下豆腐和泡软的粉条。\n炖10分钟，加盐。", minutes: 20, spice: 0 },
  { name: "西湖牛肉羹", category: "汤", ingredients: "牛肉末、豆腐、香菇、蛋清、香菜", steps: "牛肉末焯水去沫。\n加水下豆腐香菇丁。\n勾芡，淋蛋清，撒香菜。", minutes: 20, spice: 0 },
  { name: "酸辣汤", category: "汤", ingredients: "豆腐、木耳、鸡蛋、胡椒粉、醋", steps: "豆腐木耳切丝，加水煮开。\n勾芡，淋蛋花。\n胡椒粉和醋出锅前加。", minutes: 15, spice: 2 },
  { name: "疙瘩汤", category: "汤", ingredients: "面粉、番茄、鸡蛋、青菜", steps: "番茄炒出汁，加水烧开。\n面粉加水搅成疙瘩，拨进锅里。\n淋蛋花，下青菜。", minutes: 20, spice: 0 },
  { name: "菌菇汤", category: "汤", ingredients: "香菇、金针菇、豆腐、鸡蛋", steps: "菌菇洗净焯一下。\n加水煮开，下豆腐。\n淋蛋花，加盐。", minutes: 12, spice: 0 },
  { name: "萝卜炖羊肉", category: "汤", ingredients: "羊肉、白萝卜、姜、葱", steps: "羊肉焯水，加姜炖30分钟。\n下萝卜块。\n再炖20分钟，加盐撒葱。", minutes: 60, spice: 0 },
  { name: "银耳莲子汤", category: "汤", ingredients: "银耳、莲子、红枣、冰糖", steps: "银耳泡发撕小朵。\n加莲子红枣炖40分钟。\n冰糖调味。", minutes: 50, spice: 0 },
  { name: "绿豆汤", category: "汤", ingredients: "绿豆、冰糖", steps: "绿豆洗净，加水大火煮开。\n小火煮到开花。\n冰糖调味，放凉更好喝。", minutes: 40, spice: 0 },
  { name: "小米粥", category: "主食", ingredients: "小米", steps: "小米淘洗一遍。\n水开下锅，小火熬30分钟。\n熬出米油关火焖5分钟。", minutes: 35, spice: 0 },
  { name: "皮蛋瘦肉粥", category: "主食", ingredients: "大米、皮蛋、瘦肉、姜", steps: "大米熬成粥底。\n肉丝腌一下，和皮蛋下锅。\n再煮10分钟，加盐撒葱。", minutes: 45, spice: 0 },
  { name: "扬州炒饭", category: "主食", ingredients: "米饭、鸡蛋、火腿、虾仁、青豆", steps: "配料切丁，分别炒熟。\n米饭下锅炒散。\n全部合匀，加盐撒葱。", minutes: 15, spice: 0 },
  { name: "炸酱面", category: "主食", ingredients: "面条、黄豆酱、肉末、黄瓜丝", steps: "肉末炒散，下黄豆酱小火炸10分钟。\n面条煮好过水。\n码上黄瓜丝，拌匀。", minutes: 25, spice: 0 },
  { name: "西红柿鸡蛋面", category: "主食", ingredients: "面条、番茄、鸡蛋", steps: "番茄炒出汁，加水烧开。\n下面条煮熟。\n淋蛋花，加盐。", minutes: 15, spice: 0 },
  { name: "热干面", category: "主食", ingredients: "碱水面、芝麻酱、萝卜干、葱", steps: "面煮好沥干拌油。\n芝麻酱加水和生抽调稀。\n浇上，撒萝卜干葱花。", minutes: 12, spice: 1 },
  { name: "担担面", category: "主食", ingredients: "面条、肉末、芽菜、花生碎、辣椒油", steps: "肉末芽菜炒香。\n碗里放辣椒油生抽醋。\n面煮好码上，撒花生碎。", minutes: 20, spice: 3 },
  { name: "馄饨", category: "主食", ingredients: "馄饨皮、猪肉末、虾皮、紫菜", steps: "肉末调馅，包成馄饨。\n碗底放紫菜虾皮生抽。\n馄饨煮浮起，连汤盛出。", minutes: 30, spice: 0 },
  { name: "煎饺", category: "主食", ingredients: "饺子、油、面粉水", steps: "饺子排进平底锅，加油煎。\n倒面粉水到饺子三分之一。\n盖盖焖到水干，底脆出锅。", minutes: 15, spice: 0 },
  { name: "手抓饼", category: "主食", ingredients: "手抓饼胚、鸡蛋、生菜", steps: "饼胚下锅煎到酥脆。\n摊一个鸡蛋贴上。\n卷生菜，对折。", minutes: 10, spice: 0 },
  { name: "葱花饼", category: "主食", ingredients: "面粉、葱花、盐", steps: "面团擀开，抹油撒盐和葱花。\n卷起来盘成圆饼。\n烙到两面金黄。", minutes: 25, spice: 0 },
  { name: "鸡蛋炒面", category: "主食", ingredients: "面条、鸡蛋、青菜、火腿", steps: "面煮到八分熟捞出。\n鸡蛋青菜火腿炒香。\n下面，生抽老抽翻匀。", minutes: 12, spice: 0 },
  { name: "蒜泥白肉", category: "凉菜", ingredients: "五花肉、蒜、生抽、辣椒油", steps: "五花肉整块煮熟。\n切薄片摆盘。\n蒜泥生抽辣椒油调汁浇上。", minutes: 30, spice: 2 },
  { name: "夫妻肺片", category: "凉菜", ingredients: "牛杂、花生碎、辣椒油、花椒粉", steps: "牛杂卤熟，切薄片。\n辣椒油花椒粉生抽调汁。\n浇上撒花生碎。", minutes: 40, spice: 3 },
  { name: "凉拌木耳", category: "凉菜", ingredients: "木耳、洋葱、香菜、醋", steps: "木耳泡发焯水。\n洋葱切丝，香菜切段。\n醋生抽香油拌匀。", minutes: 10, spice: 1 },
  { name: "凉拌菠菜", category: "凉菜", ingredients: "菠菜、花生、蒜", steps: "菠菜焯水，挤干切段。\n蒜末生抽醋调汁。\n拌匀撒花生。", minutes: 10, spice: 0 },
  { name: "糖拌番茄", category: "凉菜", ingredients: "番茄、白糖", steps: "番茄切片摆盘。\n撒白糖。\n腌10分钟出汁再吃。", minutes: 10, spice: 0 },
  { name: "泡椒凤爪", category: "凉菜", ingredients: "鸡爪、泡椒、柠檬、姜", steps: "鸡爪煮熟，过冰水。\n泡椒水加柠檬片。\n泡4小时以上入味。", minutes: 30, spice: 2 },
  { name: "盐水毛豆", category: "凉菜", ingredients: "毛豆、八角、花椒、盐", steps: "毛豆剪两头。\n盐水加八角花椒煮10分钟。\n泡着入味。", minutes: 20, spice: 0 },
  { name: "老醋花生", category: "凉菜", ingredients: "花生、洋葱、老醋、糖", steps: "花生小火炸酥。\n老醋加糖熬化。\n浇在花生和洋葱上。", minutes: 15, spice: 0 },
  { name: "凉拌海带丝", category: "凉菜", ingredients: "海带丝、蒜、醋、辣椒油", steps: "海带丝焯水过凉。\n蒜末醋生抽调汁。\n拌匀，滴辣椒油。", minutes: 10, spice: 1 },
];

/* 精选 = 前 26 道（有真实成品图）：点菜页默认展示、随便来一道从这里抽 */
export const FEATURED_NAMES: string[] = CATALOG.slice(0, 26).map((d) => d.name);
const FEATURED_SET = new Set(FEATURED_NAMES);
export const isFeatured = (name: string): boolean => FEATURED_SET.has(name);

/* 常见别名 → 目录标准名：报菜名、搜菜、自由点菜时都认 */
export const ALIASES: Record<string, string> = {
  西红柿炒鸡蛋: "番茄炒蛋",
  西红柿炒蛋: "番茄炒蛋",
  番茄炒鸡蛋: "番茄炒蛋",
  拍黄瓜: "凉拌黄瓜",
  酸辣土豆丝: "土豆丝",
  炒土豆丝: "土豆丝",
  番茄鸡蛋汤: "番茄蛋汤",
  西红柿蛋汤: "番茄蛋汤",
  青椒炒肉: "青椒肉丝",
  糖醋小排: "糖醋排骨",
  番茄鸡蛋面: "西红柿鸡蛋面",
  炒饭: "蛋炒饭",
};

const BY_NAME = new Map(CATALOG.map((d) => [d.name, d]));

/* 按菜名找目录菜：先精确、再别名；找不到返回 null */
export function findCatalog(raw: string): CatalogDish | null {
  const name = raw.trim().replace(/\s+/g, "");
  if (!name) return null;
  const direct = BY_NAME.get(name);
  if (direct) return direct;
  const target = ALIASES[name];
  return target ? (BY_NAME.get(target) ?? null) : null;
}

/* 只报了菜名、目录里又没有时，按名字猜个分类，别全堆在荤菜里 */
export function guessCategory(name: string): CatalogDish["category"] {
  if (/汤|羹/.test(name)) return "汤";
  if (/面|饭|饺|馄饨|粥|饼|粉条|粉丝/.test(name)) return "主食";
  if (/凉拌|拍黄瓜|糖拌|泡椒|盐水|老醋/.test(name)) return "凉菜";
  if (
    !/肉|鱼|虾|蟹|鸡|鸭|牛|羊|猪|排骨|里脊|蛋/.test(name) &&
    /菜|瓜|茄|豆|菇|笋|藕|萝卜|山药|木耳|腐竹|菠菜|生菜|油菜|空心菜/.test(name)
  )
    return "素菜";
  return "荤菜";
}

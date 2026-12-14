import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const dishes = sqliteTable("dishes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  category: text("category", {
    enum: ["荤菜", "素菜", "汤", "主食", "凉菜"],
  })
    .notNull()
    .default("荤菜"),
  ingredients: text("ingredients").notNull().default(""),
  steps: text("steps").notNull().default(""),
  minutes: integer("minutes").notNull().default(20),
  spice: integer("spice").notNull().default(0),
  // 这道菜是谁的菜谱：家里人的名字，空字符串是还没署名
  owner: text("owner").notNull().default(""),
  // 做法来源：""是自己写的，"catalog"是内置菜谱带出的参考做法，不冒充自家秘方
  stepsSource: text("steps_source").notNull().default(""),
  favorite: integer("favorite").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  mealDate: text("meal_date").notNull(),
  meal: text("meal", { enum: ["早餐", "午餐", "晚餐"] })
    .notNull()
    .default("晚餐"),
  // 谁点的：家里人的名字（自由文本，不再写死老婆/老公）；不记谁做，谁有空谁做
  orderedBy: text("ordered_by").notNull().default(""),
  note: text("note").notNull().default(""),
  status: text("status", { enum: ["待做", "做着呢", "开饭了", "已取消"] })
    .notNull()
    .default("待做"),
  rating: integer("rating").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
});

export const orderItems = sqliteTable("order_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id").notNull(),
  dishId: integer("dish_id"),
  dishName: text("dish_name").notNull(),
  qty: integer("qty").notNull().default(1),
  note: text("note").notNull().default(""),
  done: integer("done").notNull().default(0),
  // 下单时带上的菜谱快照（点内置菜库的菜时用）：只随这单走，不因此算谁会做这道菜
  ingredients: text("ingredients").notNull().default(""),
  steps: text("steps").notNull().default(""),
  minutes: integer("minutes"),
});

export const ingredientChecks = sqliteTable("ingredient_checks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id").notNull(),
  ingredient: text("ingredient").notNull(),
  checked: integer("checked").notNull().default(0),
});

/* 想吃清单：想吃、但家里还没人会做的菜。谁会做谁认领，认领后才进认领人的菜谱 */
export const wishes = sqliteTable("wishes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  wantedBy: text("wanted_by").notNull().default(""),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

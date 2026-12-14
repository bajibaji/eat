import {
defineAction,
z,
type ActionsModule,
type Ctx,
} from "@hatch/space-sdk";
import { asc, desc, eq, and } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import * as schema from "./schema";

const category = z.enum(["荤菜", "素菜", "汤", "主食", "凉菜"]);
// 家里人的名字：自由文本，谁加的菜、谁点的单都记名字，不再写死老婆/老公
const personName = z.string().trim().min(1, "先选你是谁").max(12);
const meal = z.enum(["早餐", "午餐", "晚餐"]);
const status = z.enum(["待做", "做着呢", "开饭了", "已取消"]);

const dishFields = {
  name: z.string().trim().min(1, "菜名不能为空").max(30),
  category,
  ingredients: z.string().trim().max(500).default(""),
  steps: z.string().trim().max(1500).default(""),
  minutes: z.number().int().min(1).max(600).default(20),
  spice: z.number().int().min(0).max(3).default(0),
  owner: z.string().trim().max(12).default(""),
};

const dishOut = z.object({
  id: z.number(),
  name: z.string(),
  category,
  ingredients: z.string(),
  steps: z.string(),
  minutes: z.number(),
  spice: z.number(),
  owner: z.string(),
  favorite: z.boolean(),
  timesOrdered: z.number(),
});

const orderOut = z.object({
  id: z.number(),
  mealDate: z.string(),
  meal,
  orderedBy: z.string(),
  note: z.string(),
  status,
  rating: z.number(),
  createdAt: z.string(),
  items: z.array(
    z.object({
      id: z.number(),
      dishId: z.number().nullable(),
      dishName: z.string(),
      qty: z.number(),
      note: z.string(),
      done: z.boolean(),
      ingredients: z.string(),
      steps: z.string(),
      minutes: z.number().nullable(),
    }),
  ),
  checkedIngredients: z.array(z.string()),
});

async function loadState(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const dishRows = await db
    .select()
    .from(schema.dishes)
    .orderBy(desc(schema.dishes.favorite), asc(schema.dishes.id));
  const orderRows = await db
    .select()
    .from(schema.orders)
    .orderBy(desc(schema.orders.id))
    .limit(100);
  const itemRows = await db
    .select()
    .from(schema.orderItems)
    .orderBy(asc(schema.orderItems.id));
  const checkRows = await db.select().from(schema.ingredientChecks);

  const dishById = new Map(dishRows.map((d) => [d.id, d]));
  const times = new Map<number, number>();
  for (const it of itemRows) {
    if (it.dishId != null) times.set(it.dishId, (times.get(it.dishId) ?? 0) + 1);
  }

  return {
    dishes: dishRows.map((d) => ({
      id: d.id,
      name: d.name,
      category: d.category,
      ingredients: d.ingredients,
      steps: d.steps,
      minutes: d.minutes,
      spice: d.spice,
      owner: d.owner,
      favorite: d.favorite === 1,
      timesOrdered: times.get(d.id) ?? 0,
    })),
    orders: orderRows.map((o) => ({
      id: o.id,
      mealDate: o.mealDate,
      meal: o.meal,
      orderedBy: o.orderedBy,
      note: o.note,
      status: o.status,
      rating: o.rating,
      createdAt: o.createdAt.toISOString(),
      items: itemRows
        .filter((it) => it.orderId === o.id)
        .map((it) => {
          const dish = it.dishId != null ? dishById.get(it.dishId) : undefined;
          return {
            id: it.id,
            dishId: it.dishId,
            dishName: it.dishName,
            qty: it.qty,
            note: it.note,
            done: it.done === 1,
            ingredients: dish?.ingredients ?? "",
            steps: dish?.steps ?? "",
            minutes: dish?.minutes ?? null,
          };
        }),
      checkedIngredients: checkRows
        .filter((c) => c.orderId === o.id && c.checked === 1)
        .map((c) => c.ingredient),
    })),
  };
}

const stateResponse = z.object({
  dishes: z.array(dishOut),
  orders: z.array(orderOut),
});
const okResponse = z.object({ ok: z.literal(true) });

export const Actions = {
  getState: defineAction({
    description: "读取全部菜谱和点单（待做与历史）。",
    request: z.object({}),
    response: stateResponse,
    handler: async (ctx): Promise<z.infer<typeof stateResponse>> => loadState(ctx),
  }),

  addDish: defineAction({
    description: "往我家菜谱里加一道菜。",
    request: z.object(dishFields),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.dishes).values(args).returning();
      if (!row) throw new Error("加菜失败，再试一次");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  batchAddDishes: defineAction({
    description: "一次把多道菜批量加进菜谱：同名已有的跳过，返回实际加了哪些、跳过哪些。",
    request: z.object({
      dishes: z.array(z.object(dishFields)).min(1, "至少报一道菜").max(30, "一次最多30道"),
    }),
    response: z.object({
      added: z.array(z.string()),
      skipped: z.array(z.string()),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const existing = await db.select({ name: schema.dishes.name }).from(schema.dishes);
      const have = new Set(existing.map((d) => d.name));
      const added: string[] = [];
      const skipped: string[] = [];
      const fresh: (typeof args.dishes)[number][] = [];
      for (const d of args.dishes) {
        if (have.has(d.name)) {
          skipped.push(d.name);
        } else {
          have.add(d.name);
          fresh.push(d);
          added.push(d.name);
        }
      }
      if (fresh.length > 0) {
        const statements: BatchItem<"sqlite">[] = fresh.map((d) =>
          db.insert(schema.dishes).values(d),
        );
        const [first, ...rest] = statements;
        if (first) await db.batch([first, ...rest]);
      }
      ctx.invalidateQueries();
      return { added, skipped };
    },
  }),

  updateDish: defineAction({
    description: "修改一道菜的菜谱。",
    request: z.object({ id: z.number().int(), ...dishFields }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const { id, ...fields } = args;
      await db.update(schema.dishes).set(fields).where(eq(schema.dishes.id, id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteDish: defineAction({
    description: "从我家菜谱删掉一道菜，历史点单不受影响。",
    request: z.object({ id: z.number().int() }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.dishes).where(eq(schema.dishes.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  toggleFavorite: defineAction({
    description: "收藏或取消收藏一道菜。",
    request: z.object({ id: z.number().int(), favorite: z.boolean() }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.dishes)
        .set({ favorite: args.favorite ? 1 : 0 })
        .where(eq(schema.dishes.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  placeOrder: defineAction({
    description:
      "下一张点单：谁点的、哪天哪顿、点哪些菜（不指定谁做，谁有空谁做）。推荐菜带菜谱一起传，会自动加入点单人的菜谱。",
    request: z.object({
      mealDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      meal,
      orderedBy: personName,
      note: z.string().trim().max(200).default(""),
      items: z
        .array(
          z.object({
            dishId: z.number().int().nullable().default(null),
            dishName: z.string().trim().min(1).max(30),
            qty: z.number().int().min(1).max(9).default(1),
            note: z.string().trim().max(60).default(""),
            // 推荐菜首次点选时带上菜谱，落库进我家菜谱
            newDish: z.object(dishFields).nullable().default(null),
          }),
        )
        .min(1, "至少点一道菜")
        .max(20),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();

      // 推荐菜先入我家菜谱（同名已有则复用）
      const existing = await db.select().from(schema.dishes);
      const byName = new Map(existing.map((d) => [d.name, d.id]));
      const resolved: { dishId: number | null; dishName: string; qty: number; note: string }[] = [];
      for (const it of args.items) {
        let dishId = it.dishId;
        if (dishId == null && it.newDish) {
          const found = byName.get(it.newDish.name);
          if (found != null) {
            dishId = found;
          } else {
            // 第一次点的推荐菜进点单人的菜谱
            const [row] = await db
              .insert(schema.dishes)
              .values({ ...it.newDish, owner: it.newDish.owner || args.orderedBy })
              .returning();
            if (row) {
              dishId = row.id;
              byName.set(row.name, row.id);
            }
          }
        }
        resolved.push({ dishId, dishName: it.dishName, qty: it.qty, note: it.note });
      }

      const [order] = await db
        .insert(schema.orders)
        .values({
          mealDate: args.mealDate,
          meal: args.meal,
          orderedBy: args.orderedBy,
          note: args.note,
          status: "待做",
        })
        .returning();
      if (!order) throw new Error("下单失败，再试一次");

      const statements: BatchItem<"sqlite">[] = resolved.map((it) =>
        db.insert(schema.orderItems).values({ orderId: order.id, ...it }),
      );
      const [first, ...rest] = statements;
      if (first) await db.batch([first, ...rest]);

      ctx.invalidateQueries();
      return { id: order.id };
    },
  }),

  setOrderStatus: defineAction({
    description: "改点单状态：待做、做着呢、开饭了、已取消。",
    request: z.object({ id: z.number().int(), status }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.orders)
        .set({
          status: args.status,
          finishedAt: args.status === "开饭了" ? new Date() : null,
        })
        .where(eq(schema.orders.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  toggleItemDone: defineAction({
    description: "把点单里一道菜标成做好了或没做好。",
    request: z.object({ itemId: z.number().int(), done: z.boolean() }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.orderItems)
        .set({ done: args.done ? 1 : 0 })
        .where(eq(schema.orderItems.id, args.itemId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  rateOrder: defineAction({
    description: "给一顿饭打分，1 到 5 分，0 是清掉。",
    request: z.object({
      id: z.number().int(),
      rating: z.number().int().min(0).max(5),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.orders)
        .set({ rating: args.rating })
        .where(eq(schema.orders.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteOrder: defineAction({
    description: "删掉一张点单记录。",
    request: z.object({ id: z.number().int() }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const statements: BatchItem<"sqlite">[] = [
        db.delete(schema.orderItems).where(eq(schema.orderItems.orderId, args.id)),
        db.delete(schema.ingredientChecks).where(eq(schema.ingredientChecks.orderId, args.id)),
        db.delete(schema.orders).where(eq(schema.orders.id, args.id)),
      ];
      const [first, ...rest] = statements;
      if (first) await db.batch([first, ...rest]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  toggleIngredient: defineAction({
    description: "买菜清单里勾掉或取消勾掉一样食材。",
    request: z.object({
      orderId: z.number().int(),
      ingredient: z.string().trim().min(1).max(40),
      checked: z.boolean(),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .select()
        .from(schema.ingredientChecks)
        .where(
          and(
            eq(schema.ingredientChecks.orderId, args.orderId),
            eq(schema.ingredientChecks.ingredient, args.ingredient),
          ),
        );
      if (row) {
        await db
          .update(schema.ingredientChecks)
          .set({ checked: args.checked ? 1 : 0 })
          .where(eq(schema.ingredientChecks.id, row.id));
      } else {
        await db.insert(schema.ingredientChecks).values({
          orderId: args.orderId,
          ingredient: args.ingredient,
          checked: args.checked ? 1 : 0,
        });
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  renameOwner: defineAction({
    description: "家里人改名：菜谱署名和历史点单里的点单人一起跟着改。",
    request: z.object({ from: personName, to: personName }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      if (args.from !== args.to) {
        const statements: BatchItem<"sqlite">[] = [
          db.update(schema.dishes).set({ owner: args.to }).where(eq(schema.dishes.owner, args.from)),
          db
            .update(schema.orders)
            .set({ orderedBy: args.to })
            .where(eq(schema.orders.orderedBy, args.from)),
        ];
        const [first, ...rest] = statements;
        if (first) await db.batch([first, ...rest]);
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;

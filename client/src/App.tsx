import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { CATALOG, findCatalog, guessCategory, isFeatured, type CatalogDish } from "./catalog";
import { DISH_IMAGES, dishEmojiFor, dishImageFor } from "./dishImages";
import {
  AuroraBackground,
  Magnet,
  ParallaxLayer,
  Reveal,
  SplitText,
  TiltedSpotlightCard,
} from "./effects";
import { HeroBowl } from "./hero3d";
import { LATEST_VERSION, UPDATES } from "./updates";

gsap.registerPlugin(ScrollTrigger);

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type Dish = State["dishes"][number];
type Order = State["orders"][number];
type Meal = "早餐" | "午餐" | "晚餐";
type Category = CatalogDish["category"];
type Tab = "点菜" | "待做" | "菜谱" | "记录";
type ThemePref = "auto" | "light" | "dark";

const CATEGORIES: Category[] = ["荤菜", "素菜", "汤", "主食", "凉菜"];
const SPICE = ["不辣", "微辣", "中辣", "很辣"];
/* 辣度 -1 = 还没填，不能当成不辣；用时 0 = 还没填，不能编一个数 */
const spiceLabel = (s: number): string => (s === -1 ? "辣度未填" : (SPICE[s] ?? "不辣"));
const minutesLabel = (m: number): string => (m > 0 ? `约${m}分钟` : "用时未填");

/* 把一个菜名变成落库载荷：内置菜库认识的带参考做法，不认识的只存名字、用时辣度留未填 */
function dishPayloadFor(
  name: string,
  owner: string,
): CatalogDish & { owner: string; stepsSource: "" | "catalog" } {
  const found = findCatalog(name);
  return found
    ? { ...found, owner, stepsSource: "catalog" }
    : {
        name,
        category: guessCategory(name),
        ingredients: "",
        steps: "",
        minutes: 0,
        spice: -1,
        owner,
        stepsSource: "",
      };
}
const MEALS: Meal[] = ["早餐", "午餐", "晚餐"];
/* 不分工：人人都能点菜、接单、做菜，页签人人一样；身份只用来给菜谱和点单署名 */
const ALL_TABS: Tab[] = ["点菜", "待做", "菜谱", "记录"];
const DEFAULT_PEOPLE = ["佳哥", "卷哥"];
/* 旧称呼迁移：名单和署名里再出现老婆/老公，一律换成佳哥/卷哥 */
const NAME_MIGRATION: Record<string, string> = { 老婆: "佳哥", 老公: "卷哥" };
const migrateName = (n: string): string => NAME_MIGRATION[n] ?? n;

/* 更新公告记录在 client/src/updates.ts：每次更新新增一条，看过不再弹 */

/* 每类菜一个色块：荤菜机体紫、素菜荧光绿、汤靛蓝、主食橙、凉菜薄荷 */
const CAT_STYLE: Record<Category, { bg: string; fg: string }> = {
  荤菜: { bg: "var(--cat-meat-bg)", fg: "var(--cat-meat-fg)" },
  素菜: { bg: "var(--cat-veg-bg)", fg: "var(--cat-veg-fg)" },
  汤: { bg: "var(--cat-soup-bg)", fg: "var(--cat-soup-fg)" },
  主食: { bg: "var(--cat-staple-bg)", fg: "var(--cat-staple-fg)" },
  凉菜: { bg: "var(--cat-cold-bg)", fg: "var(--cat-cold-fg)" },
};

type CartItem = {
  key: string;
  dishId: number | null;
  name: string;
  qty: number;
  note: string;
  minutes: number | null;
  newDish: CatalogDish | null;
  /* 点的是谁的拿手菜（点家人的菜时有，点菜库/自由菜名时没有） */
  ownerName?: string;
};

function dateStr(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}
function addDays(base: Date, n: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + n);
  return d;
}
function dateLabel(s: string): string {
  const today = dateStr(new Date());
  if (s === today) return "今天";
  if (s === dateStr(addDays(new Date(), 1))) return "明天";
  if (s === dateStr(addDays(new Date(), 2))) return "后天";
  const d = new Date(`${s}T00:00:00`);
  const week = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][d.getDay()] ?? "";
  return `${d.getMonth() + 1}月${d.getDate()}日 ${week}`;
}
function defaultMeal(): Meal {
  const h = new Date().getHours();
  if (h < 10) return "早餐";
  if (h < 15) return "午餐";
  return "晚餐";
}
function splitIngredients(s: string): string[] {
  return s.split(/[、，,]/).map((x) => x.trim()).filter(Boolean);
}

/* ---------- 基础件（Tailwind + Motion） ---------- */

const springTap = { type: "spring", stiffness: 500, damping: 28 } as const;

function Btn({
  children,
  onClick,
  variant = "primary",
  className = "",
  disabled,
  ariaLabel,
  ariaExpanded,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "soft" | "ghost" | "outline" | "danger-soft" | "white" | "dark" | "leaf";
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
  ariaExpanded?: boolean;
}) {
  const styles: Record<string, string> = {
    primary: "bg-tomato text-white shadow-[0_10px_24px_-10px_rgba(108,43,217,0.7)]",
    soft: "bg-soft text-ink",
    ghost: "bg-transparent text-ink",
    outline: "bg-card text-ink ring-1 ring-line",
    "danger-soft": "bg-[var(--cat-meat-bg)] text-[var(--cat-meat-fg)]",
    white: "bg-white text-tomato-deep shadow-[0_10px_24px_-10px_rgba(0,0,0,0.45)]",
    dark: "bg-ink text-cream shadow-[0_16px_36px_-12px_rgba(30,16,54,0.55)]",
    leaf: "bg-leaf text-white shadow-[0_10px_24px_-10px_rgba(87,150,10,0.7)]",
  };
  return (
    <motion.button
      type="button"
      aria-label={ariaLabel}
      aria-expanded={ariaExpanded}
      disabled={disabled}
      onClick={onClick}
      whileTap={disabled ? undefined : { scale: 0.96 }}
      transition={springTap}
      className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full font-bold transition-opacity disabled:cursor-not-allowed disabled:opacity-40 ${styles[variant]} ${className}`}
    >
      {children}
    </motion.button>
  );
}

function PillGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  layoutId,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  layoutId: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((opt) => {
        const selected = opt === value;
        return (
          <motion.button
            key={opt}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(opt)}
            whileTap={{ scale: 0.94 }}
            transition={springTap}
            className={`relative flex min-h-11 cursor-pointer items-center justify-center rounded-full px-4 py-2.5 text-base font-bold ${
              selected ? "text-white" : "bg-card text-ink ring-1 ring-line"
            }`}
          >
            {selected && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-full bg-tomato shadow-[0_10px_24px_-10px_rgba(108,43,217,0.7)]"
              />
            )}
            <span className="relative">{opt}</span>
          </motion.button>
        );
      })}
    </div>
  );
}

const inputCls =
  "w-full rounded-2xl bg-soft px-4 py-3 text-base text-ink outline-none ring-1 ring-transparent transition placeholder:text-dim focus:bg-card focus:ring-tomato";

function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  /* 抽屉开着时锁住背景滚动（真正滚的是外壳根容器），免得手指在抽屉上滑、后面页面跟着跑；
     桌面端按 Esc 也能关。关掉/卸载时恢复。 */
  useEffect(() => {
    if (!open) return;
    const root = document.querySelector<HTMLElement>("[data-generated-space-root]");
    const prevOverflow = root?.style.overflow ?? "";
    if (root) root.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      if (root) root.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
        <div className="fixed inset-0 z-40">
          <motion.div
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            onClick={onClose}
            className="absolute inset-0 bg-black/45"
          />
          <motion.div
            role="dialog"
            aria-label={title}
            initial={{ y: "105%" }}
            animate={{ y: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 34 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 90 || info.velocity.y > 600) onClose();
            }}
            className="absolute inset-x-0 bottom-0 mx-auto flex max-h-[92dvh] max-w-[430px] flex-col rounded-t-[28px] bg-card shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between px-5 pt-3">
              <span aria-hidden className="absolute left-1/2 top-2 h-1.5 w-12 -translate-x-1/2 rounded-full bg-line" />
              <h2 className="pt-2 text-2xl font-extrabold tracking-tight">{title}</h2>
              <Btn variant="soft" ariaLabel="关闭" onClick={onClose} className="mt-2 size-11 text-lg">
                ×
              </Btn>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
            {footer && <div className="shrink-0 px-5 pt-2 pb-safe">{footer}</div>}
          </motion.div>
        </div>
  );
}

function Stepper({ qty, name, onChange }: { qty: number; name: string; onChange: (q: number) => void }) {
  return (
    <span className="flex shrink-0 items-center gap-1">
      <Btn variant="outline" ariaLabel={`${name}少一份`} onClick={() => onChange(qty - 1)} className="size-11 text-lg">
        −
      </Btn>
      <span className="relative w-6 text-center text-base font-extrabold" aria-label={`${name}份数`}>
          <motion.span
            key={qty}
            initial={{ y: 10 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: "spring", stiffness: 500, damping: 30 }}
            className="inline-block"
          >
            {qty}
          </motion.span>
      </span>
      <Btn ariaLabel={`${name}多一份`} onClick={() => onChange(Math.min(9, qty + 1))} className="size-11 text-lg">
        ＋
      </Btn>
    </span>
  );
}

function StatusChip({ status }: { status: Order["status"] }) {
  const styles: Record<Order["status"], string> = {
    待做: "bg-[var(--cat-meat-bg)] text-[var(--cat-meat-fg)]",
    做着呢: "bg-[var(--cat-staple-bg)] text-[var(--cat-staple-fg)]",
    开饭了: "bg-[var(--cat-veg-bg)] text-[var(--cat-veg-fg)]",
    已取消: "bg-soft text-dim",
  };
  return (
    <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold ${styles[status]}`}>{status}</span>
  );
}

function RecipeSteps({
  ingredients,
  steps,
  source,
}: {
  ingredients: string;
  steps: string;
  source?: string;
}) {
  return (
    <div className="space-y-1.5 text-base leading-relaxed">
      {ingredients && (
        <p>
          <span className="font-bold text-tomato">主料 </span>
          {ingredients}
        </p>
      )}
      {steps && source === "catalog" && (
        <p>
          <span className="rounded-full bg-soft px-2.5 py-0.5 text-xs font-bold text-dim">
            参考做法 · 来自内置菜库，不是自家秘方
          </span>
        </p>
      )}
      {steps ? (
        steps
          .split("\n")
          .filter(Boolean)
          .map((s, i) => (
            <p key={i}>
              <span className="font-bold text-dim">{i + 1}.</span> {s}
            </p>
          ))
      ) : (
        <p className="text-dim">还没写做法，做的人自由发挥。</p>
      )}
    </div>
  );
}

function SectionHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <Reveal className="mt-9">
      <div className="flex items-baseline gap-2">
        <h2 className="text-2xl font-extrabold tracking-tight">{title}</h2>
        {sub && <span className="text-sm font-medium text-dim">{sub}</span>}
      </div>
    </Reveal>
  );
}

/* 菜品小图：有成品图用图（自家菜名带了有图的菜就借图），没图按菜名给图标，
   再没有回落分类色块首字。round/tile 没图没图标时不占位，返回 null。 */
function DishThumb({
  name,
  category,
  shape,
}: {
  name: string;
  category?: Category;
  shape: "row" | "mini" | "round" | "tile";
}) {
  const img = dishImageFor(name);
  const [imgOk, setImgOk] = useState(true);
  const emoji = dishEmojiFor(name);
  const c = category ? CAT_STYLE[category] : null;
  const box =
    shape === "row"
      ? "size-14 rounded-2xl"
      : shape === "mini"
        ? "size-11 rounded-xl"
        : shape === "round"
          ? "size-11 rounded-full"
          : "size-14 rounded-xl";
  if (img && imgOk) {
    return (
      <img
        src={img}
        alt={`${name}成品图`}
        loading="lazy"
        decoding="async"
        onError={() => setImgOk(false)}
        className={`${box} shrink-0 object-cover ring-1 ring-line`}
      />
    );
  }
  if (emoji) {
    return (
      <span
        aria-hidden
        className={`flex ${box} shrink-0 items-center justify-center ring-1 ring-line ${
          shape === "row" || shape === "tile" ? "text-3xl" : "text-2xl"
        }`}
        style={{ backgroundColor: c?.bg ?? "var(--soft)" }}
      >
        {emoji}
      </span>
    );
  }
  if ((shape === "row" || shape === "mini") && c) {
    return (
      <span
        aria-hidden
        className={`flex ${box} shrink-0 items-center justify-center font-extrabold ring-1 ring-line ${
          shape === "row" ? "text-2xl" : "text-lg"
        }`}
        style={{ backgroundColor: c.bg, color: c.fg }}
      >
        {name.slice(0, 1)}
      </span>
    );
  }
  return null;
}

function Expand({ open, children }: { open: boolean; children: ReactNode }) {
  if (!open) return null;
  return (
        <motion.div
          initial={{ height: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 32 }}
          className="overflow-hidden"
        >
          {children}
        </motion.div>
  );
}

/* ---------- 主壳 ---------- */

export function App() {
  const queryClient = useQueryClient();
  const state = useQuery({ queryKey: ["state"], queryFn: () => api.getState({}) });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const reduce = useReducedMotion();

  /* 滚动：页面滚的是外壳的 [data-generated-space-root] 容器，不是 window。
     之前 Lenis 接管 window 并拦下滚轮/触摸的默认滚动，容器纹丝不动，页面就滚不了。
     现在撤掉 Lenis 走原生滚动，ScrollTrigger 在 effects.tsx 里认这个容器当 scroller。 */

  /* 家里人名单 + 我是谁（只署名用：加的菜进谁的菜谱、点单记谁点的），都存本地 */
  const [people, setPeople] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("people");
      const arr: unknown = raw ? JSON.parse(raw) : null;
      if (Array.isArray(arr)) {
        const names = arr
          .filter((x): x is string => typeof x === "string" && x.trim() !== "")
          .map(migrateName);
        if (names.length > 0) return [...new Set(names)];
      }
    } catch {
      /* 名单坏了就回默认 */
    }
    return DEFAULT_PEOPLE;
  });
  const [me, setMe] = useState<string>(() => {
    const saved = localStorage.getItem("me-name") ?? localStorage.getItem("role");
    return saved && saved.trim() !== "" ? migrateName(saved) : (DEFAULT_PEOPLE[0] ?? "佳哥");
  });
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  /* 更新公告：本地已看版本号之后的新记录合并成一次弹，关掉才记已看 */
  const unseenUpdates = useMemo(() => {
    const seen = localStorage.getItem("announcement-seen");
    const idx = UPDATES.findIndex((u) => u.version === seen);
    return idx >= 0 ? UPDATES.slice(idx + 1) : UPDATES;
  }, []);
  const [announceOpen, setAnnounceOpen] = useState(unseenUpdates.length > 0);
  const closeAnnouncement = () => {
    localStorage.setItem("announcement-seen", LATEST_VERSION);
    setAnnounceOpen(false);
  };
  const myName = people.includes(me) ? me : (people[0] ?? me);

  const [tab, setTab] = useState<Tab>("点菜");
  const [notice, setNotice] = useState("");
  /* 提示条 4 秒后自己消失，不用每次手动点 ×；新提示进来重新计时 */
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(t);
  }, [notice]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [mealDate, setMealDate] = useState(() => dateStr(new Date()));
  const [meal, setMeal] = useState<Meal>(defaultMeal);
  const [orderNote, setOrderNote] = useState("");

  /* 深浅色：auto 跟系统，light/dark 手动定死，都记在本地 */
  const [themePref, setThemePref] = useState<ThemePref>(() => {
    const t = localStorage.getItem("theme-pref");
    return t === "dark" || t === "light" ? t : "auto";
  });
  useEffect(() => {
    const root = document.documentElement;
    if (themePref === "auto") {
      delete root.dataset.theme;
      localStorage.removeItem("theme-pref");
    } else {
      root.dataset.theme = themePref;
      localStorage.setItem("theme-pref", themePref);
    }
  }, [themePref]);

  const fail = () => setNotice("没存上，检查一下再试一次。");
  const placeOrder = useMutation({
    mutationFn: () =>
      api.placeOrder({
        mealDate,
        meal,
        orderedBy: myName,
        note: orderNote.trim(),
        items: cart.map((c) => ({
          dishId: c.dishId,
          dishName: c.name,
          qty: c.qty,
          note: c.note.trim(),
          newDish: c.newDish,
        })),
      }),
    onSuccess: () => {
      /* 先用当前选择拼提示，再把日期/餐次复位到今天/当前餐次，
         不然下一单打开点菜单还停在上次选的日子，容易点错天 */
      const placedLabel = `${dateLabel(mealDate)}${meal}`;
      setCart([]);
      setOrderNote("");
      setSheetOpen(false);
      setMealDate(dateStr(new Date()));
      setMeal(defaultMeal());
      setTab("待做");
      setNotice(`点好了，${placedLabel}，谁有空谁做。`);
    },
    onError: fail,
    onSettled: invalidate,
  });

  const renameOwner = useMutation({
    mutationFn: (args: { from: string; to: string }) => api.renameOwner(args),
    onError: fail,
    onSettled: invalidate,
  });

  /* 名单改动落本地；改名还要把菜谱署名和历史点单一起改（renameOwner） */
  const savePeople = (next: string[]) => {
    setPeople(next);
    localStorage.setItem("people", JSON.stringify(next));
  };
  const switchMe = (name: string) => {
    setMe(name);
    localStorage.setItem("me-name", name);
  };
  const addPerson = (name: string) => {
    if (people.includes(name)) {
      setNotice(`「${name}」已经在名单里了。`);
      return;
    }
    savePeople([...people, name]);
    setNotice(`「${name}」加进家里人了。`);
  };
  const renamePerson = (from: string, to: string) => {
    if (from === to) return;
    if (people.includes(to)) {
      setNotice(`「${to}」已经在名单里了。`);
      return;
    }
    savePeople(people.map((p) => (p === from ? to : p)));
    if (me === from) switchMe(to);
    renameOwner.mutate({ from, to });
    setNotice(`改好了，${from}的菜谱和点单都记到${to}名下。`);
  };
  const removePerson = (name: string) => {
    if (people.length <= 1) {
      setNotice("至少留一个人。");
      return;
    }
    const next = people.filter((p) => p !== name);
    savePeople(next);
    if (me === name && next[0]) switchMe(next[0]);
    setNotice(`「${name}」移出名单，名下的菜谱还留着。`);
  };

  /* 迁移后的名单/身份写回本地，旧称呼不再留底 */
  useEffect(() => {
    try {
      localStorage.setItem("people", JSON.stringify(people));
      localStorage.setItem("me-name", myName);
    } catch {
      /* 存不上不影响用 */
    }
    // 只在挂载时写一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const data = state.data;

  /* 库里已存的旧称呼署名（菜谱 owner、点单 orderedBy）一次性改成佳哥/卷哥，改完打标记不再重复跑 */
  const renamedRef = useRef(false);
  useEffect(() => {
    if (!data || renamedRef.current) return;
    renamedRef.current = true;
    try {
      if (localStorage.getItem("names-v2")) return;
      localStorage.setItem("names-v2", "1");
    } catch {
      /* 标记存不上也只多跑一次空改名，无妨 */
    }
    const stale = new Set<string>();
    for (const d of data.dishes) if (NAME_MIGRATION[d.owner]) stale.add(d.owner);
    for (const o of data.orders) if (NAME_MIGRATION[o.orderedBy]) stale.add(o.orderedBy);
    for (const from of stale) {
      const to = NAME_MIGRATION[from];
      if (to) renameOwner.mutate({ from, to });
    }
    // renameOwner 是稳定的 mutation 引用
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  /* 切页/数据回来后让 ScrollTrigger 重新量位置，Reveal 才不会错位 */
  useEffect(() => {
    const raf = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => cancelAnimationFrame(raf);
  }, [tab, data]);

  /* 切页签回到顶部：真正滚动的是外壳根容器，window 只是兜底。
     不然在长列表底部切过去，新页签也停在半中间，还得往上翻。 */
  useEffect(() => {
    document.querySelector("[data-generated-space-root]")?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }, [tab]);

  const pending = useMemo(
    () =>
      (data?.orders ?? [])
        .filter((o) => o.status === "待做" || o.status === "做着呢")
        .sort((a, b) =>
          a.mealDate === b.mealDate
            ? MEALS.indexOf(a.meal) - MEALS.indexOf(b.meal)
            : a.mealDate < b.mealDate
              ? -1
              : 1,
        ),
    [data],
  );

  const addToCart = (item: Omit<CartItem, "qty" | "note">) => {
    setCart((prev) => {
      const found = prev.find((c) => c.key === item.key);
      if (found) return prev.map((c) => (c.key === item.key ? { ...c, qty: Math.min(9, c.qty + 1) } : c));
      return [...prev, { ...item, qty: 1, note: "" }];
    });
  };
  const setQty = (key: string, qty: number) => {
    setCart((prev) =>
      qty <= 0 ? prev.filter((c) => c.key !== key) : prev.map((c) => (c.key === key ? { ...c, qty } : c)),
    );
  };
  const cartCount = cart.reduce((n, c) => n + c.qty, 0);
  const cartMinutes = cart.reduce((n, c) => n + (c.minutes ?? 0) * c.qty, 0);

  return (
    <div className="relative mx-auto min-h-dvh w-full max-w-[430px] bg-cream text-ink shadow-[0_0_0_1px_var(--line),0_0_64px_rgba(30,16,54,0.22)]">
      <SafeAreaTopScrim backgroundColor="var(--cream)" />

      <header className="mx-auto max-w-[430px] px-4 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="我是谁" className="flex flex-wrap rounded-full bg-card p-1 shadow-sm ring-1 ring-line">
              {people.map((p) => {
                const selected = myName === p;
                return (
                  <motion.button
                    key={p}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => switchMe(p)}
                    whileTap={{ scale: 0.95 }}
                    transition={springTap}
                    className={`relative flex min-h-11 cursor-pointer items-center rounded-full px-4 py-2 text-base font-bold ${
                      selected ? "text-white" : "text-dim"
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId="role-pill"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-full bg-tomato"
                      />
                    )}
                    <span className="relative">我是{p}</span>
                  </motion.button>
                );
              })}
            </div>
            <Btn variant="soft" onClick={() => setPeopleOpen(true)} ariaLabel="管理家里人" className="min-h-11 px-4 py-2 text-sm">
              家里人
            </Btn>
          </div>
          <div className="flex items-center gap-2">
          <Btn variant="soft" onClick={() => setFeedbackOpen(true)} ariaLabel="许愿" className="min-h-11 px-4 py-2 text-sm">
            许愿
          </Btn>
          <motion.button
            type="button"
            aria-label={`深浅色切换，当前${{ auto: "自动", light: "浅色", dark: "深色" }[themePref]}，点按切换`}
            onClick={() =>
              setThemePref(themePref === "auto" ? "light" : themePref === "light" ? "dark" : "auto")
            }
            whileTap={{ scale: 0.95 }}
            transition={springTap}
            className="flex min-h-11 cursor-pointer items-center rounded-full bg-card px-4 text-sm font-bold text-ink shadow-sm ring-1 ring-line"
          >
            深浅 · {{ auto: "自动", light: "浅色", dark: "深色" }[themePref]}
          </motion.button>
          </div>
        </div>
        <p className="mt-3 px-1 text-sm font-medium text-dim">
          菜谱按人分，各加各的；点菜做菜人人都能干，这单记在点的人名下。
        </p>
      </header>

      <main className="mx-auto max-w-[430px] px-4 pb-48">
        <AnimatePresence>
        {notice && (
            <motion.div
              key="notice"
              initial={{ y: -12, scale: 0.98 }}
              animate={{ y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ type: "spring", stiffness: 380, damping: 28 }}
              className="mt-4 flex items-center justify-between gap-3 rounded-[20px] bg-ink px-4 py-3 text-cream shadow-lg"
              role="status"
            >
              <p className="text-base font-semibold">{notice}</p>
              <Btn variant="ghost" ariaLabel="关掉提示" onClick={() => setNotice("")} className="size-11 shrink-0 text-cream">
                ×
              </Btn>
            </motion.div>
        )}
        </AnimatePresence>

        {state.isPending && (
          <div className="flex flex-col items-center gap-4 py-24">
            <motion.div
              aria-hidden
              animate={reduce ? undefined : { rotate: 360 }}
              transition={{ repeat: Infinity, duration: 0.9, ease: "linear" }}
              className="size-10 rounded-full border-4 border-soft border-t-tomato"
            />
            <p className="text-lg font-medium text-dim">翻菜单中…</p>
          </div>
        )}
        {state.error && (
          <div className="mt-6 rounded-[24px] bg-card p-5 text-center shadow-sm ring-1 ring-line">
            <p className="text-lg font-bold">菜单没翻开。</p>
            <Btn onClick={() => state.refetch()} className="mt-3 min-h-11 px-5 py-2">
              再试一次
            </Btn>
          </div>
        )}

        {data && (
          <div key={tab}>
              {tab === "点菜" && (
                <OrderTab
                  data={data}
                  pending={pending}
                  cart={cart}
                  addToCart={addToCart}
                  setQty={setQty}
                  goPending={() => setTab("待做")}
                  setNotice={setNotice}
                  myName={myName}
                />
              )}
              {tab === "待做" && (
                <PendingTab orders={pending} goOrder={() => setTab("点菜")} setNotice={setNotice} />
              )}
              {tab === "菜谱" && (
                <RecipesTab data={data} people={people} myName={myName} setNotice={setNotice} />
              )}
              {tab === "记录" && (
                <HistoryTab
                  data={data}
                  setNotice={setNotice}
                  myName={myName}
                  reorder={(order) => {
                    setCart(
                      order.items.map((it) => ({
                        key: it.dishId != null ? `dish-${it.dishId}` : `free-${it.dishName}`,
                        dishId: it.dishId,
                        name: it.dishName,
                        qty: it.qty,
                        note: it.note,
                        minutes: it.minutes,
                        newDish: null,
                        ownerName: it.owner || undefined,
                      })),
                    );
                    setTab("点菜");
                    setSheetOpen(true);
                  }}
                />
              )}
          </div>
        )}
      </main>

      {/* 底部导航：悬浮胶囊，选中态共享元素滑动 */}
      <nav aria-label="主导航" className="fixed inset-x-0 bottom-0 z-30 pb-safe">
        <div className="mx-auto max-w-[430px] px-4 pb-3">
          <div className="flex rounded-full bg-card p-1.5 shadow-[0_16px_36px_-14px_rgba(30,16,54,0.45)] ring-1 ring-line">
            {ALL_TABS.map((t) => {
              const selected = tab === t;
              return (
                <motion.button
                  key={t}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setTab(t)}
                  whileTap={{ scale: 0.95 }}
                  transition={springTap}
                  className={`relative flex-1 cursor-pointer rounded-full py-3.5 text-base font-bold ${
                    selected ? "text-white" : "text-dim"
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="tab-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-full bg-tomato shadow-[0_10px_24px_-10px_rgba(108,43,217,0.8)]"
                    />
                  )}
                  <span className="relative inline-flex items-center gap-1">
                    {t}
                    {t === "待做" && pending.length > 0 && (
                      <span
                        className={`flex size-5 items-center justify-center rounded-full text-xs font-extrabold ${
                          selected ? "bg-white text-tomato-deep" : "bg-tomato text-white"
                        }`}
                      >
                        {pending.length}
                      </span>
                    )}
                  </span>
                </motion.button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* 点单条 */}
      <AnimatePresence>
      {cart.length > 0 && tab === "点菜" && (
          <motion.div
            key="cart-bar"
            initial={{ y: 90 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 90, opacity: 0 }}
            transition={{ type: "spring", stiffness: 340, damping: 30 }}
            className="fixed inset-x-0 bottom-24 z-30 mx-auto max-w-[430px] px-4"
          >
            <Btn variant="dark" onClick={() => setSheetOpen(true)} className="h-14 w-full justify-between px-5">
              <span className="flex items-center gap-2.5 text-base font-semibold">
                <span className="relative flex size-7 items-center justify-center overflow-hidden rounded-full bg-tomato text-sm font-extrabold text-white">
                    <motion.span
                      key={cartCount}
                      initial={{ y: 14 }}
                      animate={{ y: 0, opacity: 1 }}
                      transition={{ type: "spring", stiffness: 500, damping: 30 }}
                    >
                      {cartCount}
                    </motion.span>
                </span>
                已点 {cartCount} 道{cartMinutes > 0 ? ` · 约${cartMinutes}分钟` : ""}
              </span>
              <span className="text-base font-extrabold">看点单 →</span>
            </Btn>
          </motion.div>
      )}
      </AnimatePresence>

      {/* 点单确认 */}
      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="点菜单"
        footer={
          <div className="pb-3">
            <Btn
              disabled={cart.length === 0 || placeOrder.isPending}
              onClick={() => placeOrder.mutate()}
              className="h-14 w-full text-lg font-extrabold"
            >
              {placeOrder.isPending ? "下单中…" : "下单"}
            </Btn>
          </div>
        }
      >
        <div className="space-y-6">
          <div>
            <p className="mb-2.5 text-base font-bold">哪天吃</p>
            <div className="flex flex-wrap items-center gap-2">
              <PillGroup
                label="哪天吃"
                layoutId="meal-date-pill"
                options={[0, 1, 2].map((n) => dateLabel(dateStr(addDays(new Date(), n))))}
                value={dateLabel(mealDate)}
                onChange={(label) => {
                  const n = ["今天", "明天", "后天"].indexOf(label);
                  if (n >= 0) setMealDate(dateStr(addDays(new Date(), n)));
                }}
              />
              <input
                type="date"
                aria-label="选日期"
                value={mealDate}
                onChange={(e) => e.target.value && setMealDate(e.target.value)}
                className="min-h-11 rounded-full bg-soft px-4 py-3 text-base text-ink outline-none ring-1 ring-transparent focus:ring-tomato"
              />
            </div>
          </div>
          <div>
            <p className="mb-2.5 text-base font-bold">哪一顿</p>
            <PillGroup label="哪一顿" layoutId="meal-pill" options={MEALS} value={meal} onChange={setMeal} />
          </div>
          <div>
            <p className="mb-2.5 text-base font-bold">谁点的</p>
            <p className="rounded-2xl bg-soft px-4 py-3 text-base font-semibold">
              {myName}点的
              <span className="ml-2 text-sm font-medium text-dim">不指定谁做，谁有空谁做</span>
            </p>
          </div>

          <div className="border-t border-line" />
          <ul className="space-y-4">
              {cart.map((c) => (
                <motion.li
                  key={c.key}
                  initial={{ y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: "spring", stiffness: 360, damping: 30 }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-lg font-extrabold">
                      {c.name}
                      {c.ownerName && (
                        <span className="ml-1.5 text-sm font-semibold text-dim">{c.ownerName}的拿手菜</span>
                      )}
                    </span>
                    <Stepper qty={c.qty} name={c.name} onChange={(q) => setQty(c.key, q)} />
                  </div>
                  <input
                    aria-label={`${c.name}备注`}
                    placeholder="备注：少辣、多放葱…"
                    value={c.note}
                    onChange={(e) =>
                      setCart((prev) => prev.map((x) => (x.key === c.key ? { ...x, note: e.target.value } : x)))
                    }
                    className={`${inputCls} mt-2`}
                  />
                </motion.li>
              ))}
          </ul>
          {cart.length === 0 && <p className="py-4 text-center text-dim">还没点菜。</p>}

          <input
            {...FIELDS.placeOrder.note}
            aria-label="整单备注"
            placeholder="整单备注：早点开饭…"
            value={orderNote}
            onChange={(e) => setOrderNote(e.target.value)}
            className={inputCls}
          />
        </div>
      </Sheet>

      {/* 家里人管理：改名会把菜谱署名和历史点单一起改 */}
      <PeopleSheet
        open={peopleOpen}
        onClose={() => setPeopleOpen(false)}
        people={people}
        onAdd={addPerson}
        onRename={renamePerson}
        onRemove={removePerson}
        setNotice={setNotice}
      />

      {/* 许愿：填好点提交，Cloudflare 接口自动在 bajibaji/eat 生成 PR 条目 */}
      <FeedbackSheet open={feedbackOpen} onClose={() => setFeedbackOpen(false)} page={tab} />

      {/* 更新公告：没看过的更新合并展示，关掉才记已看 */}
      <Sheet
        open={announceOpen}
        onClose={closeAnnouncement}
        title="更新公告"
        footer={
          <Btn onClick={closeAnnouncement} className="min-h-12 w-full py-3 text-lg font-extrabold">
            知道了
          </Btn>
        }
      >
        <div className="space-y-7">
          {unseenUpdates.map((u) => (
            <div key={u.version} className="space-y-5">
              <p className="text-sm font-bold text-dim">{u.version}</p>
              <div>
                <h3 className="text-lg font-extrabold text-tomato">你提的需求</h3>
                <ul className="mt-2 space-y-1.5">
                  {u.asked.map((s) => (
                    <li key={s} className="flex gap-2 text-base font-medium leading-relaxed">
                      <span aria-hidden className="shrink-0 font-extrabold text-tomato">
                        ·
                      </span>
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-tomato">我们改了什么</h3>
                <ul className="mt-2 space-y-1.5">
                  {u.changed.map((s) => (
                    <li key={s} className="flex gap-2 text-base font-medium leading-relaxed">
                      <span aria-hidden className="shrink-0 font-extrabold text-leaf">
                        ·
                      </span>
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </Sheet>
    </div>
  );
}

/* ---------- 许愿（原反馈问题） ---------- */

/* 提交后由 Cloudflare 上的 eat Worker 接口（worker.js 里的 /api/feedback）拿密钥
   自动在 bajibaji/eat 建分支和 PR，不跳 GitHub 页面。接口地址相对当前站点：
   Cloudflare 版同源命中 Worker；空间版没有这个接口，会如实提示提交失败。 */
const FEEDBACK_API = "api/feedback";

type FeedbackPhase =
  | { kind: "edit" }
  | { kind: "sending" }
  | { kind: "done"; prNumber: number; prUrl: string }
  | { kind: "error"; message: string };

function FeedbackSheet({ open, onClose, page }: { open: boolean; onClose: () => void; page: string }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [phase, setPhase] = useState<FeedbackPhase>({ kind: "edit" });
  const ready = title.trim() !== "" && body.trim() !== "";

  const submit = async () => {
    if (!ready || phase.kind === "sending") return;
    setPhase({ kind: "sending" });
    try {
      const res = await fetch(FEEDBACK_API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          page,
          version: LATEST_VERSION,
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      const rec = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
      if (res.ok && rec.ok === true && typeof rec.prUrl === "string") {
        setPhase({
          kind: "done",
          prNumber: typeof rec.prNumber === "number" ? rec.prNumber : 0,
          prUrl: rec.prUrl,
        });
        return;
      }
      /* 服务端给了说法就用服务端的（如 Cloudflare 接口未配密钥的 503）；
         没给说法又 404，说明请求根本没到接口——多半是在空间里打开的，
         空间没有这个接口，如实告诉用户去 Cloudflare 版提交，不再笼统说网络问题 */
      let message: string;
      if (typeof rec.error === "string" && rec.error) {
        message = rec.error;
      } else if (res.status === 404) {
        message =
          "这个打开方式没有许愿接口（404）：在空间里打开是提交不了的，请到 Cloudflare 部署的 eat 站点里提交，那边点提交就会自动生成 PR。";
      } else {
        message = `提交没成功（${res.status}），检查一下网络再试。`;
      }
      setPhase({ kind: "error", message });
    } catch {
      setPhase({
        kind: "error",
        message:
          "没连上许愿接口。在空间里打开是提交不了的，请到 Cloudflare 部署的 eat 站点里提交；如果已经在那边，检查一下网络再试。",
      });
    }
  };

  const close = () => {
    onClose();
    if (phase.kind === "done") {
      setTitle("");
      setBody("");
    }
    if (phase.kind !== "sending") setPhase({ kind: "edit" });
  };

  return (
    <Sheet open={open} onClose={close} title="许愿">
      <div className="space-y-4">
        {phase.kind === "done" ? (
          <>
            <p className="text-base font-medium text-ink">
              愿望提交好了，已经在 eat 仓库自动生成 PR{phase.prNumber > 0 ? ` #${phase.prNumber}` : ""}，成了一条
              具体的工作事项，不用再去 GitHub 点什么。
            </p>
            <a
              href={phase.prUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="查看刚生成的 PR"
              className="flex min-h-12 items-center justify-center rounded-full bg-soft text-lg font-extrabold text-tomato"
            >
              查看这条 PR
            </a>
            <button
              type="button"
              onClick={close}
              aria-label="完成，关闭许愿"
              className="flex min-h-12 w-full items-center justify-center rounded-full bg-tomato text-lg font-extrabold text-white shadow-[0_10px_24px_-10px_rgba(108,43,217,0.7)]"
            >
              完成
            </button>
          </>
        ) : (
          <>
            <p className="text-base font-medium text-dim">
              想要什么新东西、哪里用着不顺手，写下来点提交愿望，就会自动变成 eat 仓库里的一条 PR
              工作事项，不用跳去 GitHub、不用再登录。
            </p>
            <div>
              <label htmlFor="fb-title" className="mb-1.5 block text-base font-bold">
                愿望
              </label>
              <input
                id="fb-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="一句话说清想要什么"
                maxLength={80}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="fb-body" className="mb-1.5 block text-base font-bold">
                细说一下
              </label>
              <textarea
                id="fb-body"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="想要什么样、现在哪里不顺手…"
                maxLength={1000}
                rows={5}
                className={`${inputCls} resize-none`}
              />
            </div>
            {phase.kind === "error" && (
              <p role="alert" className="text-base font-medium text-tomato-deep">
                {phase.message}
              </p>
            )}
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!ready || phase.kind === "sending"}
              aria-label="提交愿望，自动生成 PR"
              className={`flex min-h-12 w-full items-center justify-center rounded-full text-lg font-extrabold text-white transition-opacity ${
                ready && phase.kind !== "sending"
                  ? "bg-tomato shadow-[0_10px_24px_-10px_rgba(108,43,217,0.7)]"
                  : "cursor-not-allowed bg-dim opacity-50"
              }`}
            >
              {phase.kind === "sending" ? "正在提交…" : phase.kind === "error" ? "再试一次" : "提交愿望"}
            </button>
            {!ready && <p className="text-center text-sm font-medium text-dim">愿望和细说都填上才能提交。</p>}
          </>
        )}
      </div>
    </Sheet>
  );
}

/* ---------- 家里人 ---------- */

function PeopleSheet({
  open,
  onClose,
  people,
  onAdd,
  onRename,
  onRemove,
  setNotice,
}: {
  open: boolean;
  onClose: () => void;
  people: string[];
  onAdd: (name: string) => void;
  onRename: (from: string, to: string) => void;
  onRemove: (name: string) => void;
  setNotice: (s: string) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [newName, setNewName] = useState("");
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  return (
    <Sheet open={open} onClose={onClose} title="家里人">
      <div className="space-y-6">
        <p className="text-base font-medium text-dim">
          菜谱按人分：加菜时记在谁名下，就是谁的菜谱。改名的话，名下的菜谱和点单一起跟着改。
        </p>
        <ul className="space-y-3">
          {people.map((p) => (
            <li key={p} className="flex items-center gap-2">
              <input
                aria-label={`${p}的名字`}
                value={drafts[p] ?? p}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [p]: e.target.value }))}
                className={`${inputCls} min-w-0 flex-1`}
              />
              <Btn
                variant="soft"
                className="shrink-0 px-4 py-2.5 text-base"
                onClick={() => {
                  const to = (drafts[p] ?? p).trim();
                  if (!to) {
                    setNotice("名字不能为空。");
                    return;
                  }
                  onRename(p, to);
                }}
              >
                改名
              </Btn>
              {confirmRemove === p ? (
                <Btn
                  variant="danger-soft"
                  className="shrink-0 px-4 py-2.5 text-base"
                  onClick={() => {
                    onRemove(p);
                    setConfirmRemove(null);
                  }}
                >
                  真移？
                </Btn>
              ) : (
                <Btn
                  variant="ghost"
                  ariaLabel={`把${p}移出名单`}
                  className="shrink-0 px-3 py-2.5 text-base text-dim"
                  onClick={() => setConfirmRemove(p)}
                >
                  移出
                </Btn>
              )}
            </li>
          ))}
        </ul>
        <div>
          <p className="mb-2.5 text-base font-bold">再加一个人</p>
          <div className="flex gap-2">
            <input
              aria-label="新成员的名字"
              placeholder="名字，如：妈妈"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className={`${inputCls} min-w-0 flex-1`}
            />
            <Btn
              className="shrink-0 px-5 py-3"
              onClick={() => {
                const name = newName.trim();
                if (!name) {
                  setNotice("先写个名字。");
                  return;
                }
                onAdd(name);
                setNewName("");
              }}
            >
              加进来
            </Btn>
          </div>
        </div>
      </div>
    </Sheet>
  );
}

/* ---------- 点菜 ---------- */

function DishCard({
  name,
  category,
  minutes,
  spice,
  ingredients,
  steps,
  source,
  tag,
  extraMeta,
  image,
  qty,
  open,
  onToggleOpen,
  onAdd,
  onQty,
  index,
}: {
  name: string;
  category: Category;
  minutes: number;
  spice: number;
  ingredients: string;
  steps: string;
  source?: string;
  tag?: string;
  extraMeta?: string;
  image?: string;
  qty: number;
  open: boolean;
  onToggleOpen: () => void;
  onAdd: () => void;
  onQty: (q: number) => void;
  index: number;
}) {
  const c = CAT_STYLE[category];
  const [imgOk, setImgOk] = useState(true);
  const borrowed = image ?? dishImageFor(name);
  const emoji = dishEmojiFor(name);
  const showImg = Boolean(borrowed) && imgOk;
  return (
    <Reveal delay={Math.min(index % 6, 5) * 0.05} className="h-full">
      <TiltedSpotlightCard className="rounded-[24px] bg-card shadow-[0_10px_28px_-16px_rgba(30,16,54,0.35)] ring-1 ring-line">
        <div className="flex h-full flex-col">
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${name}做法`}
            onClick={onToggleOpen}
            className="relative block h-32 w-full cursor-pointer overflow-hidden text-left"
            style={{ backgroundColor: c.bg }}
          >
            {showImg ? (
              <img
                src={borrowed}
                alt={`${name}成品图`}
                loading="lazy" decoding="async"
                onError={() => setImgOk(false)}
                className="absolute inset-0 h-full w-full object-cover"
              />
            ) : emoji ? (
              <span aria-hidden className="absolute inset-0 flex items-center justify-center text-7xl">
                {emoji}
              </span>
            ) : (
              <>
                <span
                  aria-hidden
                  className="absolute -right-1 -top-4 text-[92px] font-extrabold leading-none opacity-25"
                  style={{ color: c.fg }}
                >
                  {name.slice(0, 1)}
                </span>
                <span className="absolute bottom-2.5 left-3.5 text-4xl font-extrabold" style={{ color: c.fg }}>
                  {name.slice(0, 1)}
                </span>
              </>
            )}
            {tag && (
              <span className="absolute right-3 top-3 rounded-full bg-white/85 px-2.5 py-0.5 text-xs font-bold text-tomato-deep">
                {tag}
              </span>
            )}
            {spice > 0 && (
              <span className="absolute bottom-3 right-3 rounded-full bg-white/85 px-2.5 py-0.5 text-xs font-bold text-tomato-deep">
                {SPICE[spice]}
              </span>
            )}
          </button>

          <div className="flex flex-1 flex-col p-3.5">
            <button
              type="button"
              aria-expanded={open}
              aria-label={`${name}做法`}
              onClick={onToggleOpen}
              className="cursor-pointer text-left"
            >
              <span className="block text-xl font-extrabold leading-tight tracking-tight">{name}</span>
              <span className="mt-1 block text-sm font-medium text-dim">
                {category} · {minutesLabel(minutes)}
                {extraMeta ? ` · ${extraMeta}` : ""}
              </span>
              {ingredients && (
                <span className="mt-1 line-clamp-2 block text-sm leading-snug text-dim">{ingredients}</span>
              )}
            </button>

            <Expand open={open}>
              <div className="mt-3 border-t border-line pt-3">
                <RecipeSteps ingredients={ingredients} steps={steps} source={source} />
              </div>
            </Expand>

            <div className="mt-auto flex items-center justify-between pt-3">
              <Btn variant="ghost" ariaLabel={open ? `收起${name}做法` : `展开${name}做法`} ariaExpanded={open} onClick={onToggleOpen} className="min-h-11 px-2 py-2 text-sm text-tomato">
                {open ? "收起" : "做法"}
              </Btn>
              {qty > 0 ? (
                  <motion.span
                    key="stepper"
                    initial={{ scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ type: "spring", stiffness: 460, damping: 26 }}
                  >
                    <Stepper qty={qty} name={name} onChange={onQty} />
                  </motion.span>
                ) : (
                  <motion.span
                    key="add"
                    initial={{ scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ type: "spring", stiffness: 460, damping: 26 }}
                  >
                    <Btn ariaLabel={`点${name}`} onClick={onAdd} className="min-h-11 px-5 py-2 text-base">
                      ＋ 点它
                    </Btn>
                  </motion.span>
                )}
            </div>
          </div>
        </div>
      </TiltedSpotlightCard>
    </Reveal>
  );
}

function OrderTab({
  data,
  pending,
  cart,
  addToCart,
  setQty,
  goPending,
  setNotice,
  myName,
}: {
  data: State;
  pending: Order[];
  cart: CartItem[];
  addToCart: (item: Omit<CartItem, "qty" | "note">) => void;
  setQty: (key: string, qty: number) => void;
  goPending: () => void;
  setNotice: (s: string) => void;
  myName: string;
}) {
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<"全部" | "收藏" | Category>("全部");
  const [freeName, setFreeName] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const reduce = useReducedMotion();
  const queryClient = useQueryClient();

  /* 搜不到时记到想吃清单：只是想吃，不算谁会做；谁会做谁认领 */
  const addWish = useMutation({
    mutationFn: (name: string) => api.addWish({ name, wantedBy: myName, note: "" }),
    onSuccess: (_r, name) =>
      setNotice(`「${name}」记到想吃清单了，谁会做谁认领，不算谁的拿手菜。`),
    onError: () => setNotice("没记上，再试一次。"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
  });
  const claimWish = useMutation({
    mutationFn: (w: State["wishes"][number]) =>
      api.claimWish({ id: w.id, owner: myName, dish: dishPayloadFor(w.name, myName) }),
    onSuccess: (r, w) =>
      setNotice(
        r.added
          ? `「${w.name}」认领好了，进${myName}的菜谱，家里人马上能点。`
          : `「${w.name}」你已经有了，从想吃清单划掉。`,
      ),
    onError: () => setNotice("没认领上，再试一次。"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
  });
  const deleteWish = useMutation({
    mutationFn: (id: number) => api.deleteWish({ id }),
    onError: () => setNotice("没划掉，再试一次。"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
  });
  const [wishName, setWishName] = useState("");

  /* Hero 滚动视差：真正滚动的是外壳根容器 [data-generated-space-root]，window 不滚，
     旧写法绑 window 的 useScroll 在空间里纹丝不动，视差从来没生效过。
     改成自己监听根容器的 scroll 事件驱动 MotionValue（找不到容器时回退 window，
     Cloudflare 版是普通页面滚动）。 */
  const scrollY = useMotionValue(0);
  useEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-generated-space-root]");
    const read = () => scrollY.set(root ? root.scrollTop : window.scrollY);
    read();
    const target: HTMLElement | Window = root ?? window;
    target.addEventListener("scroll", read, { passive: true });
    return () => target.removeEventListener("scroll", read);
  }, [scrollY]);
  const heroScale = useTransform(scrollY, [0, 340], [1, 0.94]);
  const heroY = useTransform(scrollY, [0, 340], [0, 36]);
  const heroOpacity = useTransform(scrollY, [0, 340], [1, 0.55]);

  const homeNames = new Set(data.dishes.map((d) => d.name));
  const match = (name: string, category: string, ingredients: string) =>
    (cat === "全部" || category === cat) &&
    (query.trim() === "" || name.includes(query.trim()) || ingredients.includes(query.trim()));

  const home = data.dishes.filter(
    (d) => (cat !== "收藏" || d.favorite) && match(d.name, d.category, d.ingredients),
  );
  /* 推荐分层：默认只摆 26 道精选（有图）；选了具体分类或在搜，整个 101 道的库都翻出来 */
  const browsing = cat !== "全部" || query.trim() !== "";
  const recommendedAll = CATALOG.filter(
    (c) => !homeNames.has(c.name) && cat !== "收藏" && match(c.name, c.category, c.ingredients),
  );
  const recommended = browsing ? recommendedAll : recommendedAll.filter((c) => isFeatured(c.name));
  const hiddenCount = recommendedAll.length - recommended.length;
  const totalDishes = data.dishes.length + CATALOG.filter((c) => !homeNames.has(c.name)).length;
  const todayPending = pending.filter((o) => o.mealDate === dateStr(new Date()));

  const pickRandom = () => {
    const pool: Omit<CartItem, "qty" | "note">[] = [
      ...data.dishes.map((d) => ({ key: `dish-${d.id}`, dishId: d.id, name: d.name, minutes: d.minutes, newDish: null })),
      ...CATALOG.filter((c) => !homeNames.has(c.name) && isFeatured(c.name)).map((c) => ({
        key: `cat-${c.name}`,
        dishId: null,
        name: c.name,
        minutes: c.minutes,
        newDish: c,
      })),
    ];
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) {
      addToCart(pick);
      setNotice(`随便来一道：${pick.name}，已加入点单。`);
    }
  };

  const qtyOf = (key: string) => cart.find((c) => c.key === key)?.qty ?? 0;

  /* 自由菜名：内置菜库认识的（含别名）按下单带参考做法快照，不算谁会做；不认识的先按名字点 */
  const freeFound = freeName.trim() !== "" ? findCatalog(freeName) : null;
  const addFree = () => {
    const raw = freeName.trim();
    if (!raw) {
      setNotice("先写个菜名。");
      return;
    }
    if (freeFound) {
      addToCart({
        key: `cat-${freeFound.name}`,
        dishId: null,
        name: freeFound.name,
        minutes: freeFound.minutes,
        newDish: freeFound,
      });
      setFreeName("");
      setNotice(`${freeFound.name} 已加入点单，带参考做法，不算谁会做。`);
      return;
    }
    addToCart({ key: `free-${raw}`, dishId: null, name: raw, minutes: null, newDish: null });
    setFreeName("");
    setNotice(`${raw} 已加入点单。`);
  };

  return (
    <div>
      {/* Hero：Aceternity 极光 + React Bits 拆字标题 + 磁吸按钮 */}
      <motion.div
        style={reduce ? undefined : { scale: heroScale, y: heroY, opacity: heroOpacity }}
        className="mt-4"
      >
        <AuroraBackground className="rounded-[28px] bg-gradient-to-br from-[#8b5cf6] via-tomato to-[#4c1d95] shadow-[0_24px_44px_-18px_rgba(108,43,217,0.75)]">
          {/* GSAP 视差大字 + three 3D 小碗，纯装饰不挡操作 */}
          <ParallaxLayer className="absolute -right-3 -top-8 select-none text-[150px] font-extrabold leading-none text-white/10">
            饭
          </ParallaxLayer>
          <HeroBowl className="absolute -right-5 top-7 size-40" />
          <div className="relative px-5 py-6 text-white">
            <motion.p
              initial={reduce ? false : { y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 260, damping: 24 }}
              className="text-sm font-bold tracking-wide text-white/85"
            >
              今天 · {defaultMeal()} · 谁点都行，谁有空谁做
            </motion.p>
            <h1 className="mt-2 text-4xl font-extrabold leading-tight tracking-tight">
              <SplitText text="这顿吃什么？" delay={0.08} />
            </h1>
            <motion.p
              initial={reduce ? false : { y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 260, damping: 24, delay: 0.35 }}
              className="mt-2 text-base font-medium text-white/90"
            >
              挑几道，下单就开做。
            </motion.p>
            <motion.div
              initial={reduce ? false : { y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 260, damping: 24, delay: 0.45 }}
              className="mt-5 flex flex-wrap items-center gap-3"
            >
              <Magnet padding={50} magnetStrength={2.5}>
                <Btn variant="white" onClick={pickRandom} className="px-5 py-2.5 text-base">
                  随便来一道
                </Btn>
              </Magnet>
              <span className="rounded-full bg-white/20 px-3.5 py-1.5 text-sm font-bold text-white backdrop-blur">
                共 {totalDishes} 道菜
              </span>
            </motion.div>
          </div>
        </AuroraBackground>
      </motion.div>

      {todayPending.length > 0 && (
        <Reveal className="mt-4">
          <Btn
            variant="soft"
            onClick={goPending}
            className="w-full justify-between whitespace-normal rounded-[24px] px-5 py-4 text-left"
          >
            <span className="text-base font-medium">
              <span className="font-extrabold">今天已点：</span>
              {todayPending.map((o) => `${o.meal} ${o.items.map((i) => i.dishName).join("、")}（${o.status}）`).join("；")}
            </span>
            <span className="shrink-0 font-extrabold text-tomato">去看 →</span>
          </Btn>
        </Reveal>
      )}

      <Reveal className="mt-5">
        <div className="relative">
          <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg text-dim">
            ⌕
          </span>
          <input
            type="search"
            {...FIELDS.addWish.name}
            aria-label="搜菜"
            placeholder="搜菜名或食材"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-13 w-full rounded-full bg-card py-3.5 pl-11 pr-11 text-base text-ink shadow-sm outline-none ring-1 ring-line transition placeholder:text-dim focus:ring-2 focus:ring-tomato"
          />
          {query !== "" && (
            <Btn
              variant="soft"
              ariaLabel="清掉搜索"
              onClick={() => setQuery("")}
              className="absolute right-1 top-1/2 size-11 -translate-y-1/2"
            >
              ×
            </Btn>
          )}
        </div>
      </Reveal>

      <Reveal className="mt-4">
        <PillGroup
          label="按分类看"
          layoutId="cat-pill"
          options={["全部", "收藏", ...CATEGORIES]}
          value={cat}
          onChange={(v) => setCat(v as "全部" | "收藏" | Category)}
        />
      </Reveal>

      {home.length > 0 && (
        <>
          <SectionHead title="家人的拿手菜" sub={`${home.length} 道`} />
          <ul className="mt-4 grid grid-cols-2 items-stretch gap-3">
            {home.map((d, i) => {
              const key = `dish-${d.id}`;
              return (
                <li key={key} className="h-full">
                  <DishCard
                    index={i}
                    name={d.name}
                    category={d.category}
                    minutes={d.minutes}
                    spice={d.spice}
                    ingredients={d.ingredients}
                    steps={d.steps}
                    source={d.stepsSource}
                    image={DISH_IMAGES[d.name]}
                    extraMeta={[
                      d.owner ? `${d.owner}的` : "",
                      d.timesOrdered > 0 ? `点过${d.timesOrdered}次` : "",
                      d.favorite ? "收藏" : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    qty={qtyOf(key)}
                    open={openKey === key}
                    onToggleOpen={() => setOpenKey(openKey === key ? null : key)}
                    onAdd={() =>
                      addToCart({
                        key,
                        dishId: d.id,
                        name: d.name,
                        minutes: d.minutes > 0 ? d.minutes : null,
                        newDish: null,
                        ownerName: d.owner || undefined,
                      })
                    }
                    onQty={(q) => setQty(key, q)}
                  />
                </li>
              );
            })}
          </ul>
        </>
      )}

      {recommended.length > 0 && (
        <>
          <SectionHead title="内置菜库" sub={browsing ? `${recommended.length} 道` : "点时带参考做法 · 不算谁会做"} />
          <ul className="mt-4 grid grid-cols-2 items-stretch gap-3">
            {recommended.map((c, i) => {
              const key = `cat-${c.name}`;
              return (
                <li key={key} className="h-full">
                  <DishCard
                    index={i}
                    name={c.name}
                    category={c.category}
                    minutes={c.minutes}
                    spice={c.spice}
                    ingredients={c.ingredients}
                    steps={c.steps}
                    image={DISH_IMAGES[c.name]}
                    source="catalog"
                    tag="菜库"
                    qty={qtyOf(key)}
                    open={openKey === key}
                    onToggleOpen={() => setOpenKey(openKey === key ? null : key)}
                    onAdd={() => addToCart({ key, dishId: null, name: c.name, minutes: c.minutes, newDish: c })}
                    onQty={(q) => setQty(key, q)}
                  />
                </li>
              );
            })}
          </ul>
          {hiddenCount > 0 && (
            <p className="mt-4 text-center text-sm font-medium text-dim">
              还有 {hiddenCount} 道在菜库里，选个分类或搜菜名、食材就能翻到。
            </p>
          )}
        </>
      )}

      {home.length === 0 && recommended.length === 0 && (
        <div className="py-12 text-center">
          <p className="text-lg font-medium text-dim">没找到这道菜，下面直接写菜名点。</p>
          {query.trim() !== "" && (
            <Btn
              variant="outline"
              disabled={addWish.isPending}
              onClick={() => addWish.mutate(query.trim())}
              className="mt-4 min-h-11 px-5 py-2.5 text-base"
            >
              把「{query.trim()}」记到想吃清单
            </Btn>
          )}
        </div>
      )}

      <Reveal className="mt-8">
        <div className="rounded-[24px] bg-card p-5 shadow-sm ring-1 ring-line">
          <h2 className="text-xl font-extrabold tracking-tight">想吃别的？</h2>
          <div className="mt-3 flex gap-2">
            <input
              aria-label="想吃的菜名"
              placeholder="写个菜名，如：酸菜鱼"
              value={freeName}
              onChange={(e) => setFreeName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addFree();
                }
              }}
              className={`${inputCls} min-w-0 flex-1`}
            />
            <Btn className="shrink-0 px-5 py-3" onClick={addFree}>
              加入点单
            </Btn>
          </div>
          {freeFound && (
            <p className="mt-2.5 text-sm font-semibold text-leaf">
              内置菜库有「{freeFound.name}」的参考做法：下单会带上，不算谁会做这道菜。
            </p>
          )}
        </div>
      </Reveal>

      {/* 想吃清单：想吃但还没人会做的，谁会做谁认领，认领了才进认领人的菜谱 */}
      <SectionHead title="想吃清单" sub="还没人会做 · 谁会做谁认领" />
      <Reveal className="mt-4">
        <div className="rounded-[24px] bg-card p-5 shadow-sm ring-1 ring-line">
          {data.wishes.length === 0 ? (
            <p className="text-base font-medium text-dim">
              还没记。想吃哪道、家里还没人会做的，写在这儿，等会做的人认领。
            </p>
          ) : (
            <ul className="space-y-3">
              {data.wishes.map((w) => (
                <li key={w.id} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-lg font-bold">{w.name}</span>
                    <span className="block text-sm font-medium text-dim">
                      {w.wantedBy}想吃{w.note ? ` · ${w.note}` : ""}
                    </span>
                  </span>
                  <Btn
                    variant="leaf"
                    disabled={claimWish.isPending}
                    onClick={() => claimWish.mutate(w)}
                    className="min-h-11 shrink-0 px-4 py-2 text-sm"
                  >
                    我会做，认领
                  </Btn>
                  <Btn
                    variant="ghost"
                    ariaLabel={`把${w.name}从想吃清单划掉`}
                    disabled={deleteWish.isPending}
                    onClick={() => deleteWish.mutate(w.id)}
                    className="size-11 shrink-0 text-dim"
                  >
                    ×
                  </Btn>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex gap-2 border-t border-line pt-4">
            <input
              {...FIELDS.addWish.name}
              aria-label="想吃的菜名"
              placeholder="想吃哪道？如：佛跳墙"
              value={wishName}
              onChange={(e) => setWishName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  const name = wishName.trim();
                  if (name) {
                    addWish.mutate(name);
                    setWishName("");
                  }
                }
              }}
              className={`${inputCls} min-w-0 flex-1`}
            />
            <Btn
              className="shrink-0 px-5 py-3"
              disabled={addWish.isPending}
              onClick={() => {
                const name = wishName.trim();
                if (!name) {
                  setNotice("先写个菜名。");
                  return;
                }
                addWish.mutate(name);
                setWishName("");
              }}
            >
              记下来
            </Btn>
          </div>
        </div>
      </Reveal>
    </div>
  );
}

/* ---------- 待做 ---------- */

function PendingTab({
  orders,
  goOrder,
  setNotice,
}: {
  orders: Order[];
  goOrder: () => void;
  setNotice: (s: string) => void;
}) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const fail = () => setNotice("没存上，再试一次。");
  const setStatus = useMutation({
    mutationFn: (args: { id: number; status: Order["status"] }) => api.setOrderStatus(args),
    onSuccess: (_r, args) =>
      setNotice(args.status === "开饭了" ? "开饭了！" : args.status === "做着呢" ? "开做，厨房见。" : "这单取消了。"),
    onError: fail,
    onSettled: invalidate,
  });
  const toggleDone = useMutation({
    mutationFn: (args: { itemId: number; done: boolean }) => api.toggleItemDone(args),
    onError: fail,
    onSettled: invalidate,
  });
  const toggleIng = useMutation({
    mutationFn: (args: { orderId: number; ingredient: string; checked: boolean }) => api.toggleIngredient(args),
    onError: fail,
    onSettled: invalidate,
  });
  const [openItem, setOpenItem] = useState<number | null>(null);
  const [openShop, setOpenShop] = useState<number | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<number | null>(null);

  if (orders.length === 0) {
    return (
      <div className="pt-10 text-center">
        <motion.div
          initial={{ scale: 0.7 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 220, damping: 18 }}
          aria-hidden
          className="mx-auto flex size-28 items-center justify-center rounded-full bg-[var(--cat-soup-bg)] text-5xl font-extrabold text-[var(--cat-soup-fg)]"
        >
          饭
        </motion.div>
        <h2 className="mt-6 text-3xl font-extrabold tracking-tight">
          <SplitText text="还没人点菜" />
        </h2>
        <p className="mt-2 text-base text-dim">点好的单都在这儿，谁有空谁接单开做。</p>
        <Magnet className="mt-6 inline-block">
          <Btn onClick={goOrder} className="px-8 py-3.5 text-lg">
            去点菜
          </Btn>
        </Magnet>
      </div>
    );
  }

  return (
    <div>
      <div className="mt-5 flex items-baseline gap-2">
        <h2 className="text-3xl font-extrabold tracking-tight">
          <SplitText text="等着下锅" />
        </h2>
        <span className="text-sm font-medium text-dim">{orders.length} 单</span>
      </div>

      <div className="mt-5 space-y-5">
        {orders.map((o, oi) => {
          const doneCount = o.items.filter((i) => i.done).length;
          const shop = new Map<string, number>();
          for (const it of o.items)
            for (const ing of splitIngredients(it.ingredients)) shop.set(ing, (shop.get(ing) ?? 0) + 1);
          const pct = o.items.length === 0 ? 0 : (doneCount / o.items.length) * 100;
          const boughtCount = [...shop.keys()].filter((ing) => o.checkedIngredients.includes(ing)).length;
          return (
            <Reveal key={o.id} delay={oi * 0.06}>
              <section
                aria-label={`${dateLabel(o.mealDate)}${o.meal}点单`}
                className="rounded-[28px] bg-card p-5 shadow-[0_14px_34px_-18px_rgba(30,16,54,0.4)] ring-1 ring-line"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-2xl font-extrabold tracking-tight">
                      {dateLabel(o.mealDate)} · {o.meal}
                    </h3>
                    <p className="mt-0.5 text-base text-dim">
                      {o.orderedBy}点的 · 做好 {doneCount}/{o.items.length}
                    </p>
                    <p className="mt-0.5 text-base font-semibold text-tomato">
                      {o.status === "待做" ? "还没人接手，谁有空谁接" : "已有人接手，正在做"}
                    </p>
                    {o.note && <p className="mt-0.5 text-base font-medium text-tomato">备注：{o.note}</p>}
                  </div>
                  <StatusChip status={o.status} />
                </div>

                <div
                  role="progressbar"
                  aria-label="做好进度"
                  aria-valuenow={Math.round(pct)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="mt-4 h-2.5 overflow-hidden rounded-full bg-soft"
                >
                  <motion.div
                    animate={{ width: `${pct}%` }}
                    transition={{ type: "spring", stiffness: 160, damping: 24 }}
                    className={`h-full rounded-full ${doneCount === o.items.length ? "bg-leaf" : "bg-tomato"}`}
                  />
                </div>

                <ul className="mt-2">
                  {o.items.map((it, idx) => (
                    <li key={it.id}>
                      {idx > 0 && <div className="border-t border-line" />}
                      <div className="flex items-center gap-3 py-2.5">
                        <motion.button
                          type="button"
                          aria-pressed={it.done}
                          aria-label={`${it.dishName}${it.done ? "已做好，点一下取消" : "做好了点一下"}`}
                          onClick={() => toggleDone.mutate({ itemId: it.id, done: !it.done })}
                          whileTap={{ scale: 0.85 }}
                          transition={springTap}
                          className={`flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-lg font-extrabold transition-colors ${
                            it.done ? "bg-leaf text-white" : "bg-soft text-transparent ring-1 ring-line"
                          }`}
                        >
                          {it.done && (
                              <motion.span
                                initial={{ scale: 0, rotate: -30 }}
                                animate={{ scale: 1, rotate: 0 }}
                                transition={{ type: "spring", stiffness: 520, damping: 22 }}
                              >
                                ✓
                              </motion.span>
                            )}
                        </motion.button>
                        <DishThumb name={it.dishName} shape="round" />
                        <button
                          type="button"
                          aria-expanded={openItem === it.id}
                          aria-label={`${it.dishName}做法`}
                          onClick={() => setOpenItem(openItem === it.id ? null : it.id)}
                          className="min-w-0 flex-1 cursor-pointer text-left"
                        >
                          <span
                            className={`block text-xl font-extrabold tracking-tight ${
                              it.done ? "text-dim line-through" : ""
                            }`}
                          >
                            {it.dishName}
                            {it.qty > 1 && <span className="text-base text-tomato"> ×{it.qty}</span>}
                          </span>
                          <span className="block text-sm font-medium text-dim">
                            {it.owner ? `${it.owner}的拿手菜 · ` : ""}
                            {it.minutes != null ? `约${it.minutes}分钟` : ""}
                            {it.note ? ` · ${it.note}` : ""}
                            {it.steps ? " · 点看做法" : ""}
                          </span>
                        </button>
                      </div>
                      <Expand open={openItem === it.id}>
                        <div className="pb-3 pl-14">
                          <RecipeSteps ingredients={it.ingredients} steps={it.steps} source={it.stepsSource} />
                        </div>
                      </Expand>
                    </li>
                  ))}
                </ul>

                {shop.size > 0 && (
                  <div className="mt-1">
                    <Btn
                      variant="ghost"
                      ariaExpanded={openShop === o.id}
                      onClick={() => setOpenShop(openShop === o.id ? null : o.id)}
                      className="min-h-11 px-2 py-2 text-base text-tomato"
                    >
                      买菜清单（{shop.size}样{boughtCount > 0 ? ` · 已买${boughtCount}` : ""}）
                      {openShop === o.id ? "收起" : "展开"}
                    </Btn>
                    <Expand open={openShop === o.id}>
                      <ul className="flex flex-wrap gap-2 pb-2 pt-1">
                        {[...shop.entries()].map(([ing, n]) => {
                          const checked = o.checkedIngredients.includes(ing);
                          return (
                            <li key={ing}>
                              <motion.button
                                type="button"
                                aria-pressed={checked}
                                aria-label={`食材${ing}${checked ? "已买" : "没买"}`}
                                onClick={() =>
                                  toggleIng.mutate({ orderId: o.id, ingredient: ing, checked: !checked })
                                }
                                whileTap={{ scale: 0.92 }}
                                transition={springTap}
                                className={`flex min-h-11 cursor-pointer items-center rounded-full px-4 py-2.5 text-base font-semibold transition-colors ${
                                  checked ? "bg-soft text-dim line-through" : "bg-card text-ink ring-1 ring-line"
                                }`}
                              >
                                {checked ? "✓ " : ""}
                                {ing}
                                {n > 1 ? ` ×${n}` : ""}
                              </motion.button>
                            </li>
                          );
                        })}
                      </ul>
                    </Expand>
                  </div>
                )}

                <div className="mt-4 flex gap-2">
                  {o.status === "待做" &&
                    (o.items.length > 0 && doneCount === o.items.length ? (
                      <Btn
                        variant="leaf"
                        disabled={setStatus.isPending}
                        onClick={() => setStatus.mutate({ id: o.id, status: "开饭了" })}
                        className="h-13 flex-1 py-3.5 text-lg font-extrabold"
                      >
                        都做好了，开饭
                      </Btn>
                    ) : (
                      <Btn
                        disabled={setStatus.isPending}
                        onClick={() => setStatus.mutate({ id: o.id, status: "做着呢" })}
                        className="h-13 flex-1 py-3.5 text-lg font-extrabold"
                      >
                        接单，开做
                      </Btn>
                    ))}
                  {o.status === "做着呢" && (
                    <Btn
                      variant="leaf"
                      disabled={setStatus.isPending}
                      onClick={() => setStatus.mutate({ id: o.id, status: "开饭了" })}
                      className="h-13 flex-1 py-3.5 text-lg font-extrabold"
                    >
                      开饭了{doneCount < o.items.length ? `（还差${o.items.length - doneCount}道）` : ""}
                    </Btn>
                  )}
                  {confirmCancel === o.id ? (
                    <Btn
                      variant="danger-soft"
                      onClick={() => setStatus.mutate({ id: o.id, status: "已取消" })}
                      className="px-5 py-3.5 text-base"
                    >
                      真取消？
                    </Btn>
                  ) : (
                    <Btn variant="soft" onClick={() => setConfirmCancel(o.id)} className="px-5 py-3.5 text-base">
                      取消这单
                    </Btn>
                  )}
                </div>
              </section>
            </Reveal>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- 加我的拿手菜：勾选认领 / 报菜名 两个入口 ---------- */

const BATCH_MAX = 30;

type BatchPreviewItem = {
  raw: string;
  finalName: string;
  kind: "ready" | "plain" | "have" | "dup";
  dish: CatalogDish | null;
};

function BatchAddSheet({
  open,
  onClose,
  people,
  myName,
  dishes,
  setNotice,
  onDetailed,
}: {
  open: boolean;
  onClose: () => void;
  people: string[];
  myName: string;
  dishes: Dish[];
  setNotice: (s: string) => void;
  onDetailed: () => void;
}) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"pick" | "names">("pick");
  const [owner, setOwner] = useState(myName);
  /* 每次打开默认记在当前身份名下，回到勾选模式 */
  useEffect(() => {
    if (open) {
      setOwner(myName);
      setMode("pick");
    }
  }, [open, myName]);

  const ownerName = owner === "" ? "未署名" : owner;
  /* 按人算已有：同一个人同名才算重复，别人有同名菜不挡着自己再录一份 */
  const ownedNames = useMemo(
    () => new Set(dishes.filter((d) => d.owner === owner).map((d) => d.name)),
    [dishes, owner],
  );

  /* ---- 勾选认领 ---- */
  const [pickQuery, setPickQuery] = useState("");
  const [pickCat, setPickCat] = useState<"全部" | Category>("全部");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const pickList = CATALOG.filter(
    (c) =>
      (pickCat === "全部" || c.category === pickCat) &&
      (pickQuery.trim() === "" ||
        c.name.includes(pickQuery.trim()) ||
        c.ingredients.includes(pickQuery.trim())),
  );
  const togglePick = (name: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  /* ---- 报菜名 ---- */
  const [text, setText] = useState("");
  const preview = useMemo<BatchPreviewItem[]>(() => {
    const parts = text
      .split(/[\n、，,；;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const seen = new Set<string>();
    return parts.map((raw) => {
      const dish = findCatalog(raw);
      /* 名字永远按用户写的存，不强行改成菜库的标准名；
         别名命中（如西红柿炒鸡蛋）只借菜库那道的做法，不改名 */
      const finalName = raw;
      if (ownedNames.has(finalName)) return { raw, finalName, kind: "have" as const, dish };
      if (seen.has(finalName)) return { raw, finalName, kind: "dup" as const, dish };
      seen.add(finalName);
      return { raw, finalName, kind: dish ? ("ready" as const) : ("plain" as const), dish };
    });
  }, [text, ownedNames]);
  const addable = preview.filter((i) => i.kind === "ready" || i.kind === "plain");
  const overflow = addable.length > BATCH_MAX;
  const toAdd = addable.slice(0, BATCH_MAX);

  const submit = useMutation({
    mutationFn: () =>
      mode === "pick"
        ? api.batchAddDishes({
            dishes: CATALOG.filter((c) => checked.has(c.name)).map((c) => ({
              ...c,
              owner,
              stepsSource: "catalog" as const,
            })),
          })
        : api.batchAddDishes({
            dishes: toAdd.map((i) =>
              i.dish
                ? { ...i.dish, name: i.finalName, owner, stepsSource: "catalog" as const }
                : {
                    name: i.finalName,
                    category: guessCategory(i.finalName),
                    ingredients: "",
                    steps: "",
                    minutes: 0,
                    spice: -1,
                    owner,
                    stepsSource: "" as const,
                  },
            ),
          }),
    onSuccess: (r) => {
      setNotice(
        `加好了 ${r.added.length} 道，进${ownerName}的菜谱，家里人马上能点。` +
          (r.skipped.length > 0 ? ` ${r.skipped.length} 道${ownerName}已经有了，跳过。` : ""),
      );
      setText("");
      setChecked(new Set());
      onClose();
    },
    onError: () => setNotice("没存上，再试一次。"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["state"] }),
  });

  const pickCount = [...checked].filter((n) => !ownedNames.has(n)).length;
  const canSubmit = mode === "pick" ? pickCount > 0 : toAdd.length > 0;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="加我的拿手菜"
      footer={
        <div className="pb-3">
          <Btn
            disabled={!canSubmit || submit.isPending}
            onClick={() => submit.mutate()}
            className="h-14 w-full text-lg font-extrabold"
          >
            {submit.isPending
              ? "存着…"
              : mode === "pick"
                ? pickCount > 0
                  ? `把勾的 ${pickCount} 道加入${ownerName}的菜谱`
                  : "先勾几道你会做的"
                : toAdd.length > 0
                  ? `一次加 ${toAdd.length} 道`
                  : "先报几道菜"}
          </Btn>
        </div>
      }
    >
      <div className="space-y-5">
        <div>
          <p className="mb-2.5 text-base font-bold">记在谁的菜谱</p>
          <PillGroup
            label="记在谁的菜谱"
            layoutId="batch-owner-pill"
            options={[...people, ...(owner !== "" && !people.includes(owner) ? [owner] : []), "未署名"]}
            value={ownerName}
            onChange={(v) => setOwner(v === "未署名" ? "" : v)}
          />
        </div>

        <div role="group" aria-label="加菜方式" className="grid grid-cols-2 gap-2">
          {(
            [
              ["pick", "勾选我会做的"],
              ["names", "直接写菜名"],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={`flex min-h-12 cursor-pointer items-center justify-center rounded-2xl px-3 text-base font-extrabold ${
                mode === m ? "bg-tomato text-white" : "bg-soft text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === "pick" ? (
          <div className="space-y-3">
            <p className="text-base font-medium text-dim">
              常见菜都在这儿，看见你会做的就勾上，一次加入。做法先用菜库的参考做法，你的独家诀窍以后再改。
            </p>
            <input
              type="search"
              aria-label="搜常见菜"
              placeholder="搜菜名或食材"
              value={pickQuery}
              onChange={(e) => setPickQuery(e.target.value)}
              className={inputCls}
            />
            <PillGroup
              label="按分类勾"
              layoutId="pick-cat-pill"
              options={["全部", ...CATEGORIES]}
              value={pickCat}
              onChange={(v) => setPickCat(v as "全部" | Category)}
            />
            <ul className="space-y-1.5">
              {pickList.map((c) => {
                const mine = ownedNames.has(c.name);
                const on = checked.has(c.name);
                return (
                  <li key={c.name}>
                    <button
                      type="button"
                      disabled={mine}
                      aria-pressed={mine ? true : on}
                      aria-label={
                        mine ? `${c.name}，已在${ownerName}的菜谱` : `${on ? "取消勾选" : "勾选"}${c.name}`
                      }
                      onClick={() => togglePick(c.name)}
                      className={`flex min-h-12 w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left ${
                        mine
                          ? "cursor-default bg-soft text-dim"
                          : on
                            ? "cursor-pointer bg-[var(--cat-veg-bg)]"
                            : "cursor-pointer bg-soft"
                      }`}
                    >
                      <span
                        aria-hidden
                        className={`flex size-7 shrink-0 items-center justify-center rounded-lg text-base font-extrabold ${
                          mine || on ? "bg-leaf text-white" : "bg-card text-transparent ring-1 ring-line"
                        }`}
                      >
                        ✓
                      </span>
                      <span className="min-w-0 flex-1 truncate text-base font-semibold">
                        {c.name}
                        <span className="ml-2 text-sm font-medium text-dim">
                          {c.category} · {minutesLabel(c.minutes)}
                        </span>
                      </span>
                      {mine && <span className="shrink-0 text-sm font-bold text-dim">已在你的菜谱</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            {pickList.length === 0 && (
              <p className="py-4 text-center text-base font-medium text-dim">
                菜库里没搜到，换个词，或者切到「直接写菜名」自己写。
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            <p className="text-base font-medium text-dim">
              你会做的菜一口气报上来：一行一道，也能用顿号、逗号连着写。只写菜名就算录完，做法、食材、用时、辣度以后慢慢补；名字按你写的存，不改你的叫法。
            </p>
            <div>
              <label htmlFor="batch-names" className="mb-2 block text-base font-bold">
                菜名
              </label>
              <textarea
                id="batch-names"
                rows={6}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={"糖醋里脊\n我妈教的卤牛肉\n卷哥秘制咖喱饭"}
                className={`${inputCls} resize-none leading-relaxed`}
              />
            </div>
            {preview.length > 0 && (
              <div>
                <p className="mb-2 text-base font-bold">
                  先看看
                  <span className="ml-2 text-sm font-medium text-dim">
                    能加 {toAdd.length} 道
                    {preview.some((i) => i.kind === "have") &&
                      ` · ${preview.filter((i) => i.kind === "have").length} 道${ownerName}已经有了`}
                  </span>
                </p>
                <ul className="space-y-1.5">
                  {preview.map((i, idx) => (
                    <li
                      key={`${i.raw}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-2xl bg-soft px-3.5 py-2.5"
                    >
                      <span className="min-w-0 truncate text-base font-semibold">
                        {i.finalName}
                        {i.dish && i.dish.name !== i.finalName && (
                          <span className="ml-1.5 text-sm font-medium text-dim">
                            （借菜库「{i.dish.name}」的做法）
                          </span>
                        )}
                      </span>
                      {i.kind === "ready" && (
                        <span className="shrink-0 rounded-full bg-[var(--cat-veg-bg)] px-2.5 py-1 text-xs font-bold text-[var(--cat-veg-fg)]">
                          带参考做法
                        </span>
                      )}
                      {i.kind === "plain" && (
                        <span className="shrink-0 rounded-full bg-card px-2.5 py-1 text-xs font-bold text-dim ring-1 ring-line">
                          只存名字
                        </span>
                      )}
                      {i.kind === "have" && (
                        <span className="shrink-0 rounded-full bg-card px-2.5 py-1 text-xs font-bold text-dim ring-1 ring-line">
                          {ownerName}已经有了
                        </span>
                      )}
                      {i.kind === "dup" && (
                        <span className="shrink-0 rounded-full bg-card px-2.5 py-1 text-xs font-bold text-dim ring-1 ring-line">
                          重复，跳过
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                {overflow && (
                  <p className="mt-2.5 text-sm font-semibold text-tomato">
                    一次最多 {BATCH_MAX} 道，这次先加前 {BATCH_MAX} 道，剩下 {addable.length - BATCH_MAX}{" "}
                    道下次再报，不会丢。
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <Btn variant="ghost" onClick={onDetailed} className="min-h-11 px-2 py-2 text-base text-tomato">
          只加一道、想细写主料和步骤 →
        </Btn>
      </div>
    </Sheet>
  );
}


/* ---------- 菜谱 ---------- */

type DishForm = {
  id: number | null;
  name: string;
  category: Category;
  ingredients: string;
  steps: string;
  minutes: number;
  spice: number;
  owner: string;
  stepsSource: string;
};

function RecipesTab({
  data,
  people,
  myName,
  setNotice,
}: {
  data: State;
  people: string[];
  myName: string;
  setNotice: (s: string) => void;
}) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const fail = () => setNotice("没存上，再试一次。");
  const [form, setForm] = useState<DishForm | null>(null);
  const [formError, setFormError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [who, setWho] = useState<string>("全部");
  const [query, setQuery] = useState("");
  const [batchOpen, setBatchOpen] = useState(false);

  const save = useMutation({
    mutationFn: async (f: DishForm) => {
      const payload = {
        name: f.name.trim(),
        category: f.category,
        ingredients: f.ingredients.trim(),
        steps: f.steps.trim(),
        minutes: f.minutes,
        spice: f.spice,
        owner: f.owner.trim(),
        stepsSource: f.stepsSource === "catalog" ? ("catalog" as const) : ("" as const),
      };
      return f.id != null ? await api.updateDish({ id: f.id, ...payload }) : await api.addDish(payload);
    },
    onSuccess: () => {
      setForm(null);
      setNotice("菜谱存好了。");
    },
    /* 同人同名的报错把服务端原话说出来，别糊成一句没存上 */
    onError: (e) =>
      setNotice(e instanceof Error && e.message.includes("已经有") ? e.message : "没存上，再试一次。"),
    onSettled: invalidate,
  });
  const addCatalog = useMutation({
    mutationFn: (c: CatalogDish) =>
      api.addDish({ ...c, owner: myName, stepsSource: "catalog" }),
    onSuccess: (_r, c) => setNotice(`${c.name} 已加入${myName}的菜谱。`),
    onError: fail,
    onSettled: invalidate,
  });
  const fav = useMutation({
    mutationFn: (d: Dish) => api.toggleFavorite({ id: d.id, favorite: !d.favorite }),
    onError: fail,
    onSettled: invalidate,
  });
  const del = useMutation({
    mutationFn: (id: number) => api.deleteDish({ id }),
    onSuccess: () => setNotice("删掉了。"),
    onError: fail,
    onSettled: invalidate,
  });

  const homeNames = new Set(data.dishes.map((d) => d.name));
  const notYet = CATALOG.filter((c) => !homeNames.has(c.name));
  /* 推荐列表只摆精选，其余在点菜页分类/搜索里，或用批量报菜名加 */
  const notYetShown = notYet.filter((c) => isFeatured(c.name));
  const notYetHidden = notYet.length - notYetShown.length;
  /* 详细表单里菜名命中目录时，一键带出做法 */
  const formMatch = form && form.id == null ? findCatalog(form.name) : null;
  const formFilled =
    formMatch != null &&
    form != null &&
    form.ingredients === formMatch.ingredients &&
    form.steps === formMatch.steps;

  /* 按人分：名单里的人排前面，没署名的排最后；筛选值「未署名」对应 owner 为空 */
  const ownerRank = (owner: string) => {
    const i = people.indexOf(owner);
    if (i >= 0) return i;
    return owner === "" ? people.length + 1 : people.length;
  };
  const q = query.trim();
  const shownDishes = data.dishes
    .filter((d) => who === "全部" || (who === "未署名" ? d.owner === "" : d.owner === who))
    .filter((d) => q === "" || d.name.includes(q) || d.ingredients.includes(q))
    .slice()
    .sort((a, b) => ownerRank(a.owner) - ownerRank(b.owner));
  const filterOptions = [
    "全部",
    ...people,
    ...[...new Set(data.dishes.map((d) => d.owner))].filter((o) => o !== "" && !people.includes(o)),
    ...(data.dishes.some((d) => d.owner === "") ? ["未署名"] : []),
  ];

  return (
    <div>
      <div className="mt-5 flex items-center justify-between gap-2">
        <h2 className="text-3xl font-extrabold tracking-tight">
          <SplitText text="我家菜谱" />
        </h2>
        <Magnet padding={40} magnetStrength={3}>
          <Btn onClick={() => setBatchOpen(true)} className="px-5 py-2.5 text-base">
            ＋ 加我的拿手菜
          </Btn>
        </Magnet>
      </div>

      <div className="mt-4">
        <PillGroup label="看谁的菜谱" layoutId="owner-pill" options={filterOptions} value={who} onChange={setWho} />
      </div>

      <div className="relative mt-3">
        <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg text-dim">
          ⌕
        </span>
        <input
          type="search"
          aria-label="搜菜谱"
          placeholder="搜菜名或食材"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-13 w-full rounded-full bg-card py-3.5 pl-11 pr-11 text-base text-ink shadow-sm outline-none ring-1 ring-line transition placeholder:text-dim focus:ring-2 focus:ring-tomato"
        />
        {query !== "" && (
          <Btn
            variant="soft"
            ariaLabel="清掉搜索"
            onClick={() => setQuery("")}
            className="absolute right-1 top-1/2 size-11 -translate-y-1/2"
          >
            ×
          </Btn>
        )}
      </div>

      {data.dishes.length === 0 && (
        <p className="py-10 text-center text-lg font-medium text-dim">
          还没有自家菜谱。
          <br />
          从下面推荐里加，或者自己写一道。
        </p>
      )}
      {data.dishes.length > 0 && shownDishes.length === 0 && (
        <p className="py-10 text-center text-lg font-medium text-dim">
          {q !== "" ? `没搜到「${q}」，换个词试试。` : `${who}名下还没有菜，加一道吧。`}
        </p>
      )}

      <ul className="mt-5 space-y-3">
        {shownDishes.map((d, i) => {
          const showHead = who === "全部" && (i === 0 || shownDishes[i - 1]?.owner !== d.owner);
          return (
            <Fragment key={d.id}>
              {showHead && (
                <li className="pt-3 first:pt-0">
                  <p className="text-lg font-extrabold tracking-tight">
                    {d.owner ? `${d.owner}的菜谱` : "还没署名"}
                    <span className="ml-2 text-sm font-medium text-dim">
                      {shownDishes.filter((x) => x.owner === d.owner).length} 道
                    </span>
                  </p>
                </li>
              )}
              <li>
              <Reveal delay={Math.min(i % 6, 5) * 0.05}>
                <div className="rounded-[24px] bg-card p-4 shadow-sm ring-1 ring-line">
                  <div className="flex items-center gap-3">
                    <DishThumb name={d.name} category={d.category} shape="row" />
                    <button
                      type="button"
                      aria-expanded={openId === d.id}
                      aria-label={`${d.name}详情`}
                      onClick={() => setOpenId(openId === d.id ? null : d.id)}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <span className="block truncate text-xl font-extrabold tracking-tight">{d.name}</span>
                      <span className="block truncate text-sm font-medium text-dim">
                        {d.category} · {minutesLabel(d.minutes)} · {spiceLabel(d.spice)}
                        {d.timesOrdered > 0 ? ` · 点过${d.timesOrdered}次` : ""}
                      </span>
                    </button>
                    <motion.button
                      type="button"
                      aria-pressed={d.favorite}
                      aria-label={`${d.favorite ? "取消收藏" : "收藏"}${d.name}`}
                      onClick={() => fav.mutate(d)}
                      whileTap={{ scale: 0.8, rotate: -14 }}
                      transition={springTap}
                      className={`flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-xl ${
                        d.favorite ? "text-amber" : "text-dim"
                      }`}
                    >
                      {d.favorite ? "★" : "☆"}
                    </motion.button>
                  </div>
                  <Expand open={openId === d.id}>
                    <div className="pl-[4.25rem] pt-3">
                      <RecipeSteps ingredients={d.ingredients} steps={d.steps} source={d.stepsSource} />
                      <div className="flex gap-2 pt-3">
                        <Btn
                          variant="soft"
                          onClick={() => {
                            setFormError("");
                            setForm({
                              id: d.id,
                              name: d.name,
                              category: d.category,
                              ingredients: d.ingredients,
                              steps: d.steps,
                              minutes: d.minutes,
                              spice: d.spice,
                              owner: d.owner,
                              stepsSource: d.stepsSource,
                            });
                          }}
                          className="min-h-11 px-4 py-2 text-base"
                        >
                          改菜谱
                        </Btn>
                        {confirmDelete === d.id ? (
                          <Btn variant="danger-soft" onClick={() => del.mutate(d.id)} className="min-h-11 px-4 py-2 text-base">
                            真删？
                          </Btn>
                        ) : (
                          <Btn variant="ghost" onClick={() => setConfirmDelete(d.id)} className="min-h-11 px-4 py-2 text-base text-dim">
                            删掉
                          </Btn>
                        )}
                      </div>
                    </div>
                  </Expand>
                </div>
              </Reveal>
              </li>
            </Fragment>
          );
        })}
      </ul>

      {notYetShown.length > 0 && (
        <>
          <SectionHead title="内置菜库" sub="认领进我家菜谱" />
          <Reveal className="mt-4">
            <div className="rounded-[24px] bg-card px-5 py-2 shadow-sm ring-1 ring-line">
              <ul>
                {notYetShown.map((c, idx) => (
                  <li key={c.name}>
                    {idx > 0 && <div className="border-t border-line" />}
                    <div className="flex items-center gap-3 py-3">
                      <DishThumb name={c.name} category={c.category} shape="mini" />
                      <span className="min-w-0 flex-1 truncate text-lg font-bold">
                        {c.name}
                        <span className="ml-2 text-sm font-medium text-dim">
                          {c.category} · 约{c.minutes}分钟
                        </span>
                      </span>
                      <Btn
                        variant="outline"
                        ariaLabel={`把${c.name}加入我家菜谱`}
                        disabled={addCatalog.isPending}
                        onClick={() => addCatalog.mutate(c)}
                        className="min-h-11 shrink-0 px-4 py-2 text-sm"
                      >
                        加入
                      </Btn>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
          {notYetHidden > 0 && (
            <p className="mt-3 text-center text-sm font-medium text-dim">
              还有 {notYetHidden} 道在点菜页的内置菜库里；点「＋ 加我的拿手菜」可以勾选认领，一次加好多道。
            </p>
          )}
        </>
      )}

      <BatchAddSheet
        open={batchOpen}
        onClose={() => setBatchOpen(false)}
        people={people}
        myName={myName}
        dishes={data.dishes}
        setNotice={setNotice}
        onDetailed={() => {
          setBatchOpen(false);
          setFormError("");
          setForm({
            id: null,
            name: "",
            category: "荤菜",
            ingredients: "",
            steps: "",
            minutes: 20,
            spice: 0,
            owner: myName,
            stepsSource: "",
          });
        }}
      />

      <Sheet
        open={form != null}
        onClose={() => setForm(null)}
        title={form?.id != null ? "改菜谱" : "加一道菜"}
        footer={
          form && (
            <div className="pb-3">
              <Btn
                disabled={save.isPending}
                onClick={() => {
                  if (!form.name.trim()) {
                    setFormError("先写菜名。");
                    return;
                  }
                  save.mutate(form);
                }}
                className="h-14 w-full text-lg font-extrabold"
              >
                {save.isPending ? "存着…" : "存进菜谱"}
              </Btn>
            </div>
          )
        }
      >
        {form && (
          <div className="space-y-6">
            <div>
              <label htmlFor="dish-name" className="mb-2 block text-base font-bold">
                菜名
              </label>
              <input
                id="dish-name"
                {...FIELDS.addDish.name}
                placeholder="如：佳哥最爱的糖醋里脊"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={`${inputCls} text-lg ${formError ? "ring-2 ring-tomato" : ""}`}
              />
              {formError && <p className="mt-1.5 text-sm font-semibold text-tomato">{formError}</p>}
              {formMatch && !formFilled && (
                <Btn
                  variant="soft"
                  onClick={() =>
                    setForm({
                      ...form,
                      name: formMatch.name,
                      category: formMatch.category,
                      ingredients: formMatch.ingredients,
                      steps: formMatch.steps,
                      minutes: formMatch.minutes,
                      spice: formMatch.spice,
                      stepsSource: "catalog",
                    })
                  }
                  className="mt-2.5 min-h-11 px-4 py-2 text-sm"
                >
                  带出参考做法：{formMatch.name}（主料、步骤、用时都填好）
                </Btn>
              )}
              {formMatch && formFilled && (
                <p className="mt-2 text-sm font-medium text-dim">
                  这是内置菜库的参考做法，存下后会标明出处；改成你自家的就不再标了。
                </p>
              )}
            </div>
            <div>
              <p className="mb-2.5 text-base font-bold">谁的菜谱</p>
              <PillGroup
                label="谁的菜谱"
                layoutId="dish-owner-pill"
                options={[
                  ...people,
                  ...(form.owner !== "" && !people.includes(form.owner) ? [form.owner] : []),
                  "未署名",
                ]}
                value={form.owner === "" ? "未署名" : form.owner}
                onChange={(v) => setForm({ ...form, owner: v === "未署名" ? "" : v })}
              />
            </div>
            <div>
              <p className="mb-2.5 text-base font-bold">分类</p>
              <PillGroup
                label="分类"
                layoutId="dish-cat-pill"
                options={CATEGORIES}
                value={form.category}
                onChange={(v) => setForm({ ...form, category: v })}
              />
            </div>
            <div>
              <label htmlFor="dish-ingredients" className="mb-2 block text-base font-bold">
                主料（用、隔开）
              </label>
              <input
                id="dish-ingredients"
                {...FIELDS.addDish.ingredients}
                placeholder="如：里脊肉、番茄酱、淀粉"
                value={form.ingredients}
                onChange={(e) => setForm({ ...form, ingredients: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="dish-steps" className="mb-2 block text-base font-bold">
                做法（一行一步）
              </label>
              <textarea
                id="dish-steps"
                {...FIELDS.addDish.steps}
                rows={4}
                placeholder={"肉切条腌10分钟。\n裹淀粉炸到金黄。\n番茄酱加糖熬汁，裹匀。"}
                value={form.steps}
                onChange={(e) => setForm({ ...form, steps: e.target.value, stepsSource: "" })}
                className={`${inputCls} resize-none leading-relaxed`}
              />
              {form.stepsSource === "catalog" && form.steps !== "" && (
                <p className="mt-1.5 text-sm font-medium text-dim">
                  现在是内置菜库的参考做法；你一改，就按你自家的算。
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-end gap-6">
              <div>
                <label htmlFor="dish-minutes" className="mb-2 block text-base font-bold">
                  大概几分钟
                </label>
                <input
                  id="dish-minutes"
                  {...FIELDS.addDish.minutes}
                  type="number"
                  value={form.minutes}
                  onChange={(e) => setForm({ ...form, minutes: Math.max(0, Number(e.target.value) || 0) })}
                  className={`${inputCls} w-24`}
                />
                {form.minutes === 0 && (
                  <p className="mt-1.5 text-sm font-medium text-dim">用时还没填，后补也行，不用编一个数。</p>
                )}
                <div role="group" aria-label="常用用时" className="mt-2 flex flex-wrap gap-1.5">
                  {[10, 15, 20, 30, 45, 60].map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={form.minutes === m}
                      aria-label={`用时${m}分钟`}
                      onClick={() => setForm({ ...form, minutes: m })}
                      className={`flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full px-2.5 text-sm font-bold ${
                        form.minutes === m ? "bg-tomato text-white" : "bg-soft text-dim"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-2.5 text-base font-bold">辣度</p>
                <PillGroup
                  label="辣度"
                  layoutId="dish-spice-pill"
                  options={["未填", ...SPICE]}
                  value={form.spice === -1 ? "未填" : (SPICE[form.spice] ?? "不辣")}
                  onChange={(v) => setForm({ ...form, spice: v === "未填" ? -1 : SPICE.indexOf(v) })}
                />
              </div>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}

/* ---------- 记录 ---------- */

function HistoryTab({
  data,
  reorder,
  setNotice,
  myName,
}: {
  data: State;
  reorder: (o: Order) => void;
  setNotice: (s: string) => void;
  myName: string;
}) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const fail = () => setNotice("没存上，再试一次。");
  const rate = useMutation({
    mutationFn: (args: { id: number; rating: number }) => api.rateOrder(args),
    onError: fail,
    onSettled: invalidate,
  });
  const del = useMutation({
    mutationFn: (id: number) => api.deleteOrder({ id }),
    onSuccess: () => setNotice("记录删掉了。"),
    onError: fail,
    onSettled: invalidate,
  });
  /* 当初随手点的自创菜，吃过觉得好，一键收进自己的菜谱，下次直接点。
     订单里带了做法快照的（点菜库点的）优先用快照，不再去别处找 */
  const adopt = useMutation({
    mutationFn: (item: Order["items"][number]) => {
      const payload =
        item.steps !== ""
          ? {
              name: item.dishName,
              category: guessCategory(item.dishName),
              ingredients: item.ingredients,
              steps: item.steps,
              minutes: item.minutes ?? 0,
              spice: -1,
              owner: myName,
              stepsSource: "catalog" as const,
            }
          : dishPayloadFor(item.dishName, myName);
      return api.batchAddDishes({ dishes: [payload] });
    },
    onSuccess: (r, item) =>
      setNotice(
        r.added.length > 0
          ? `「${item.dishName}」收进${myName}的菜谱了。`
          : `「${item.dishName}」已经在${myName}的菜谱里了。`,
      ),
    onError: fail,
    onSettled: invalidate,
  });
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  /* 收进菜谱看的是「我名下有没有」：别人有同名菜，不挡着我收我的一份 */
  const myDishNames = new Set(data.dishes.filter((d) => d.owner === myName).map((d) => d.name));

  const past = data.orders.filter((o) => o.status === "开饭了" || o.status === "已取消");
  const eaten = data.orders.filter((o) => o.status === "开饭了");
  const dishCount = new Map<string, number>();
  for (const o of eaten) for (const it of o.items) dishCount.set(it.dishName, (dishCount.get(it.dishName) ?? 0) + 1);
  const top = [...dishCount.entries()].sort((a, b) => b[1] - a[1])[0];

  if (past.length === 0) {
    return (
      <div className="pt-16 text-center">
        <motion.div
          initial={{ scale: 0.7 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 220, damping: 18 }}
          aria-hidden
          className="mx-auto flex size-28 items-center justify-center rounded-full bg-[var(--cat-staple-bg)] text-5xl font-extrabold text-[var(--cat-staple-fg)]"
        >
          记
        </motion.div>
        <h2 className="mt-6 text-3xl font-extrabold tracking-tight">
          <SplitText text="还没吃过一顿" />
        </h2>
        <p className="mt-2 text-base text-dim">点一单，做完开饭，这里就有记录了。</p>
      </div>
    );
  }

  return (
    <div>
      <div className="mt-5">
        <h2 className="text-3xl font-extrabold tracking-tight">
          <SplitText text="吃过的" />
        </h2>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <Reveal>
          <div className="rounded-[24px] bg-tomato p-5 text-white shadow-[0_18px_36px_-16px_rgba(108,43,217,0.8)]">
            <p className="text-4xl font-extrabold">{eaten.length}</p>
            <p className="mt-1 text-sm font-bold text-white/85">一共吃了（顿）</p>
          </div>
        </Reveal>
        <Reveal delay={0.07}>
          <div className="rounded-[24px] bg-card p-5 shadow-sm ring-1 ring-line">
            <p className="truncate text-2xl font-extrabold tracking-tight">{top ? top[0] : "—"}</p>
            <p className="mt-1 text-sm font-bold text-dim">最常点{top ? ` · ${top[1]}次` : ""}</p>
          </div>
        </Reveal>
      </div>

      <div className="mt-5 space-y-4">
        {past.map((o, oi) => (
          <Reveal key={o.id} delay={Math.min(oi, 4) * 0.05}>
            <section
              aria-label={`${dateLabel(o.mealDate)}${o.meal}记录`}
              className="rounded-[24px] bg-card p-5 shadow-sm ring-1 ring-line"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-xl font-extrabold tracking-tight">
                    {dateLabel(o.mealDate)} · {o.meal}
                  </h3>
                  <p className="mt-0.5 text-sm font-medium text-dim">{o.orderedBy}点的</p>
                </div>
                <StatusChip status={o.status} />
              </div>
              <p className="mt-3 text-lg font-semibold leading-relaxed">
                {o.items.map((i) => `${i.dishName}${i.qty > 1 ? `×${i.qty}` : ""}`).join("、")}
              </p>
              {o.items.some((i) => dishImageFor(i.dishName) || dishEmojiFor(i.dishName)) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {o.items.map((i) => (
                    <DishThumb key={i.id} name={i.dishName} shape="tile" />
                  ))}
                </div>
              )}
              {o.items.some((i) => i.dishId == null && !myDishNames.has(i.dishName)) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {o.items
                    .filter((i) => i.dishId == null && !myDishNames.has(i.dishName))
                    .map((i) => (
                      <Btn
                        key={i.id}
                        variant="outline"
                        disabled={adopt.isPending}
                        onClick={() => adopt.mutate(i)}
                        className="min-h-11 px-4 py-2 text-sm"
                      >
                        ＋ 把{i.dishName}收进菜谱
                      </Btn>
                    ))}
                </div>
              )}
              {o.status === "开饭了" && (
                <div className="mt-2 flex items-center gap-0.5" role="group" aria-label="这顿打几分">
                  <span className="mr-1.5 text-base font-medium text-dim">好吃吗</span>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <motion.button
                      key={n}
                      type="button"
                      aria-pressed={n <= o.rating}
                      aria-label={`打${n}分`}
                      onClick={() => rate.mutate({ id: o.id, rating: o.rating === n ? 0 : n })}
                      whileTap={{ scale: 0.75, rotate: -16 }}
                      transition={springTap}
                      className={`flex size-11 cursor-pointer items-center justify-center text-2xl ${
                        n <= o.rating ? "text-amber" : "text-line"
                      }`}
                    >
                      ★
                    </motion.button>
                  ))}
                </div>
              )}
              <div className="mt-4 flex gap-2">
                <Btn onClick={() => reorder(o)} className="px-5 py-2.5 text-base">
                  再来一单
                </Btn>
                {confirmDelete === o.id ? (
                  <Btn variant="danger-soft" onClick={() => del.mutate(o.id)} className="px-5 py-2.5 text-base">
                    真删？
                  </Btn>
                ) : (
                  <Btn variant="soft" onClick={() => setConfirmDelete(o.id)} className="px-5 py-2.5 text-base">
                    删记录
                  </Btn>
                )}
              </div>
            </section>
          </Reveal>
        ))}
      </div>
    </div>
  );
}

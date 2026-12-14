import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  api,
  aiRecipe,
  imageForAi,
  uploadImage,
  type AiMessage,
  type AiRecipe,
  type Dish,
  type Order,
  type State,
} from "./api";
import { CATALOG, type CatalogDish } from "./catalog";
import { DISH_IMAGES } from "./dishImages";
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
type Meal = "早餐" | "午餐" | "晚餐";
type Category = CatalogDish["category"];
type Tab = "点菜" | "待做" | "菜谱" | "记录";
type ThemePref = "auto" | "light" | "dark";

const CATEGORIES: Category[] = ["荤菜", "素菜", "汤", "主食", "凉菜"];

/* 自定义上传的图优先，没有就回落到内置成品图；都没有返回 undefined，界面用分类色块 */
function dishImage(image: string | undefined, name: string): string | undefined {
  return image || DISH_IMAGES[name];
}
const SPICE = ["不辣", "微辣", "中辣", "很辣"];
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

/* 刘海/状态栏区域铺一层和页面一致的底色，滚动时内容不会从安全区漏出来 */
function SafeAreaTopScrim({ backgroundColor }: { backgroundColor: string }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0 z-50 mx-auto h-[env(safe-area-inset-top)] max-w-[430px]"
      style={{ backgroundColor }}
    />
  );
}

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
  className = "",
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  layoutId: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`flex gap-2 ${className || "flex-wrap"}`}>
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
            className={`relative flex min-h-11 shrink-0 cursor-pointer items-center justify-center rounded-full px-4 py-2.5 text-base font-bold ${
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
  panelClassName = "",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  panelClassName?: string;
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
            className={`absolute inset-x-0 bottom-0 mx-auto flex max-h-[92dvh] max-w-[430px] flex-col rounded-t-[28px] bg-card shadow-2xl ${panelClassName}`}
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

function RecipeSteps({ ingredients, steps }: { ingredients: string; steps: string }) {
  return (
    <div className="space-y-1.5 text-base leading-relaxed">
      {ingredients && (
        <p>
          <span className="font-bold text-tomato">主料 </span>
          {ingredients}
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
  /* 更新公告：本地已看版本号之后的新记录合并成一次弹，关掉才记已看。
     第一次打开不再从 v9 一条条翻，最多只展示最近两条。 */
  const unseenUpdates = useMemo(() => {
    const seen = localStorage.getItem("announcement-seen");
    const idx = UPDATES.findIndex((u) => u.version === seen);
    const list = idx >= 0 ? UPDATES.slice(idx + 1) : UPDATES;
    return list.slice(-2);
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
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div
              role="group"
              aria-label="我是谁"
              className="no-scrollbar flex min-w-0 overflow-x-auto rounded-full bg-card p-1 shadow-sm ring-1 ring-line"
            >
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
                    className={`relative flex min-h-11 shrink-0 cursor-pointer items-center rounded-full px-4 py-2 text-base font-bold ${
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
            <Btn
              variant="soft"
              onClick={() => setPeopleOpen(true)}
              ariaLabel="管理家里人"
              className="min-h-11 shrink-0 px-3 py-2 text-sm"
            >
              家人
            </Btn>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Btn
              variant="soft"
              onClick={() => setFeedbackOpen(true)}
              ariaLabel="许愿"
              className="min-h-11 px-3 py-2 text-sm"
            >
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
              className="flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-card px-3 text-sm font-bold text-ink shadow-sm ring-1 ring-line"
            >
              <span aria-hidden className="text-base leading-none">
                {{ auto: "◐", light: "☀", dark: "☾" }[themePref]}
              </span>
              {{ auto: "自动", light: "浅色", dark: "深色" }[themePref]}
            </motion.button>
          </div>
        </div>
        <p className="mt-3 px-1 text-sm font-medium text-dim">菜谱各加各的，点菜做菜谁有空谁上。</p>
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
                    <span className="text-lg font-extrabold">{c.name}</span>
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
            name="order-note"
            maxLength={200}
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
  const showImg = Boolean(image) && imgOk;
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
                src={image}
                alt={`${name}成品图`}
                loading="lazy" decoding="async"
                onError={() => setImgOk(false)}
                className="absolute inset-0 h-full w-full object-cover"
              />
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
                {category} · 约{minutes}分钟{extraMeta ? ` · ${extraMeta}` : ""}
              </span>
              {ingredients && (
                <span className="mt-1 line-clamp-2 block text-sm leading-snug text-dim">{ingredients}</span>
              )}
            </button>

            <Expand open={open}>
              <div className="mt-3 border-t border-line pt-3">
                <RecipeSteps ingredients={ingredients} steps={steps} />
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
}: {
  data: State;
  pending: Order[];
  cart: CartItem[];
  addToCart: (item: Omit<CartItem, "qty" | "note">) => void;
  setQty: (key: string, qty: number) => void;
  goPending: () => void;
  setNotice: (s: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<"全部" | "收藏" | Category>("全部");
  const [freeName, setFreeName] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const reduce = useReducedMotion();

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
  const recommended = CATALOG.filter(
    (c) => !homeNames.has(c.name) && cat !== "收藏" && match(c.name, c.category, c.ingredients),
  );
  const todayPending = pending.filter((o) => o.mealDate === dateStr(new Date()));

  const pickRandom = () => {
    const pool: Omit<CartItem, "qty" | "note">[] = [
      ...data.dishes.map((d) => ({ key: `dish-${d.id}`, dishId: d.id, name: d.name, minutes: d.minutes, newDish: null })),
      ...CATALOG.filter((c) => !homeNames.has(c.name)).map((c) => ({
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
                共 {data.dishes.length + recommended.length} 道菜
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

      {/* 搜索和分类吸顶：菜单往下翻时随时能搜、能换分类 */}
      <div className="sticky top-[env(safe-area-inset-top)] z-20 -mx-4 mt-5 bg-cream/95 px-4 pb-2 pt-2 backdrop-blur">
        <div className="relative">
          <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg text-dim">
            ⌕
          </span>
          <input
            type="search"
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
        <PillGroup
          label="按分类看"
          layoutId="cat-pill"
          options={["全部", "收藏", ...CATEGORIES]}
          value={cat}
          onChange={(v) => setCat(v as "全部" | "收藏" | Category)}
          className="no-scrollbar mt-3 flex-nowrap overflow-x-auto"
        />
      </div>

      {home.length > 0 && (
        <>
          <SectionHead title="我家菜谱" sub={`${home.length} 道`} />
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
                    image={dishImage(d.image, d.name)}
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
                    onAdd={() => addToCart({ key, dishId: d.id, name: d.name, minutes: d.minutes, newDish: null })}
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
          <SectionHead title="家常推荐" sub="点过就进我家菜谱" />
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
                    tag="推荐"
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
        </>
      )}

      {home.length === 0 && recommended.length === 0 && (
        <p className="py-12 text-center text-lg font-medium text-dim">没找到这道菜，下面直接写菜名点。</p>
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
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              }}
              className={`${inputCls} min-w-0 flex-1`}
            />
            <Btn
              className="shrink-0 px-5 py-3"
              onClick={() => {
                const name = freeName.trim();
                if (!name) {
                  setNotice("先写个菜名。");
                  return;
                }
                addToCart({ key: `free-${name}`, dishId: null, name, minutes: null, newDish: null });
                setFreeName("");
                setNotice(`${name} 已加入点单。`);
              }}
            >
              加入点单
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
                        {dishImage(it.image, it.dishName) && (
                          <img
                            src={dishImage(it.image, it.dishName)}
                            alt={`${it.dishName}成品图`}
                            loading="lazy" decoding="async"
                            className="size-11 shrink-0 rounded-full object-cover ring-1 ring-line"
                          />
                        )}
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
                            {it.minutes != null ? `约${it.minutes}分钟` : ""}
                            {it.note ? ` · ${it.note}` : ""}
                            {it.steps ? " · 点看做法" : ""}
                          </span>
                        </button>
                      </div>
                      <Expand open={openItem === it.id}>
                        <div className="pb-3 pl-14">
                          <RecipeSteps ingredients={it.ingredients} steps={it.steps} />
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
  image: string;
};

/* 成品图：自己拍一张，压缩后传到 KV；不传就沿用内置图或分类色块。 */
function DishPhotoPicker({
  form,
  onChange,
  setNotice,
}: {
  form: DishForm;
  onChange: (image: string) => void;
  setNotice: (s: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const preview = dishImage(form.image, form.name.trim());

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const url = await uploadImage(file);
      onChange(url);
      setNotice("图片传好了。");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "图片没传上，再试一次。");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="flex items-center gap-3">
      <div className="relative size-20 shrink-0 overflow-hidden rounded-2xl bg-soft ring-1 ring-line">
        {preview ? (
          <img src={preview} alt="成品图预览" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center text-2xl font-extrabold text-dim">
            {form.name.trim().slice(0, 1) || "图"}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-base font-bold">成品图</p>
        <p className="mt-0.5 text-sm font-medium text-dim">拍一张自己做的，不传就先用内置图。</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="flex min-h-11 cursor-pointer items-center rounded-full bg-soft px-4 text-sm font-bold text-ink disabled:opacity-50"
          >
            {busy ? "上传中…" : form.image ? "换一张" : "上传图片"}
          </button>
          {form.image && (
            <button
              type="button"
              onClick={() => onChange("")}
              className="flex min-h-11 cursor-pointer items-center rounded-full px-3 text-sm font-bold text-dim"
            >
              用回内置图
            </button>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void pick(e.target.files?.[0])}
        />
      </div>
    </div>
  );
}

/* ---------- AI 菜谱（DeepSeek：思考模式 + 流式 + 看图写菜谱） ---------- */

type ChatMsg =
  | { id: number; role: "user"; text: string; image?: string }
  | {
      id: number;
      role: "assistant";
      reasoning: string;
      raw: string;
      reply: string;
      dish?: AiRecipe;
      streaming: boolean;
    };

const AI_HINTS = ["来一道下饭菜", "半小时能搞定的汤", "清淡点，少油少盐"];

/* 思考过程折叠区：思考时实时展开，回答完自动收起，想看再点开 */
function ReasoningBlock({ text, streaming }: { text: string; streaming: boolean }) {
  const [open, setOpen] = useState(streaming);
  const prevStreaming = useRef(streaming);
  useEffect(() => {
    if (prevStreaming.current && !streaming) setOpen(false);
    prevStreaming.current = streaming;
  }, [streaming]);
  if (!text) return null;
  return (
    <div className="max-w-[92%]">
      <button
        type="button"
        aria-expanded={open}
        aria-label={streaming ? "AI 正在思考" : "查看 AI 的思考过程"}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-soft px-3.5 text-sm font-bold text-dim"
      >
        <span>{streaming ? "AI 正在思考…" : `思考过程 · ${text.length} 字`}</span>
        <span aria-hidden className={`inline-block transition-transform ${open ? "rotate-90" : ""}`}>
          ›
        </span>
      </button>
      {open && (
        <p className="mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-2xl bg-soft/60 px-4 py-3 text-sm leading-relaxed text-dim">
          {text}
        </p>
      )}
    </div>
  );
}

function AiRecipeSheet({
  open,
  onClose,
  myName,
  onPublish,
  published,
}: {
  open: boolean;
  onClose: () => void;
  myName: string;
  onPublish: (dish: AiRecipe) => Promise<void>;
  published: string;
}) {
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [photo, setPhoto] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [publishingName, setPublishingName] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => endRef.current?.scrollIntoView({ block: "nearest" }), 80);
    return () => clearTimeout(t);
  }, [open, msgs, busy]);

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    try {
      setPhoto(await imageForAi(file));
    } catch {
      setError("这张图读不出来，换一张试试。");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const patchAssistant = (
    id: number,
    fn: (m: Extract<ChatMsg, { role: "assistant" }>) => ChatMsg,
  ) => {
    setMsgs((prev) => prev.map((m) => (m.id === id && m.role === "assistant" ? fn(m) : m)));
  };

  const send = async (raw: string, withPhoto = photo) => {
    const t = raw.trim();
    if ((!t && !withPhoto) || busy) return;
    const userMsg: ChatMsg = {
      id: nextId.current++,
      role: "user",
      text: t || "看看这张图，帮我出个菜谱",
      image: withPhoto || undefined,
    };
    const history = [...msgs, userMsg];
    const assistantId = nextId.current++;
    setMsgs([
      ...history,
      { id: assistantId, role: "assistant", reasoning: "", raw: "", reply: "", streaming: true },
    ]);
    setInput("");
    setPhoto("");
    setBusy(true);
    setError("");
    try {
      /* 按官方多轮拼接：user 原样（可带图）；assistant 回传上一轮的原始 JSON 内容；
         思考过程（reasoning_content）不带 tools 时不需要回传 */
      const apiMessages: AiMessage[] = history.map((m) => {
        if (m.role === "user") {
          if (m.image) {
            return {
              role: "user" as const,
              content: [
                { type: "text" as const, text: m.text },
                { type: "image_url" as const, image_url: { url: m.image, detail: "low" as const } },
              ],
            };
          }
          return { role: "user" as const, content: m.text };
        }
        return { role: "assistant" as const, content: m.raw };
      });
      const res = await aiRecipe(apiMessages, (d) => {
        patchAssistant(assistantId, (m) => ({
          ...m,
          reasoning: d.reasoning ? m.reasoning + d.reasoning : m.reasoning,
          raw: d.content ? m.raw + d.content : m.raw,
        }));
      });
      patchAssistant(assistantId, (m) => ({
        ...m,
        streaming: false,
        reasoning: res.reasoning || m.reasoning,
        raw: res.raw || m.raw,
        reply: res.reply || "菜谱写好了。",
        dish: res.dish,
      }));
    } catch (e) {
      setMsgs((prev) => prev.filter((m) => m.id !== assistantId));
      setError(e instanceof Error ? e.message : "AI 没回应，再试一次。");
    } finally {
      setBusy(false);
    }
  };

  const publish = async (dish: AiRecipe) => {
    setPublishingName(dish.name);
    setError("");
    try {
      await onPublish(dish);
    } catch (e) {
      setError(e instanceof Error ? e.message : "没发布上，再试一次。");
    } finally {
      setPublishingName("");
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="AI 菜谱"
      panelClassName="h-[84dvh]"
      footer={
        <div className="pb-3">
          {photo && (
            <div className="mb-2 flex items-center gap-2">
              <div className="relative">
                <img
                  src={photo}
                  alt="待发送的图片"
                  className="size-16 rounded-2xl object-cover ring-1 ring-line"
                />
                <button
                  type="button"
                  aria-label="去掉这张图"
                  onClick={() => setPhoto("")}
                  className="absolute -right-1.5 -top-1.5 flex size-7 cursor-pointer items-center justify-center rounded-full bg-ink text-sm font-bold text-cream"
                >
                  ×
                </button>
              </div>
              <span className="text-sm font-medium text-dim">会连同图片一起发给 AI</span>
            </div>
          )}
          <div className="flex items-end gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => void pickPhoto(e.target.files?.[0])}
            />
            <Btn
              variant="soft"
              ariaLabel="给 AI 发一张图"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className="size-12 shrink-0 text-sm"
            >
              ＋图
            </Btn>
            <textarea
              aria-label="跟 AI 说想吃什么"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              rows={1}
              maxLength={300}
              placeholder="想吃啥？比如：番茄牛腩"
              className={`${inputCls} max-h-28 min-h-12 flex-1 resize-none overflow-y-auto leading-snug`}
            />
            <Btn
              ariaLabel="发送"
              disabled={busy || (input.trim() === "" && !photo)}
              onClick={() => void send(input)}
              className="size-12 shrink-0 text-lg"
            >
              ↑
            </Btn>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {msgs.length === 0 && (
          <div className="space-y-3">
            <p className="text-base font-medium leading-relaxed text-dim">
              像聊天一样说要吃什么，也可以发一张冰箱、食材或想复刻的菜的照片。AI 会先想一遍再写菜谱，
              点「发布到我家菜谱」就进{myName}的菜谱，能直接点单；不满意就接着说「牛肉换成猪肉」「再辣一点」。
            </p>
            <div className="flex flex-wrap gap-2">
              {AI_HINTS.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => void send(h)}
                  className="flex min-h-11 cursor-pointer items-center rounded-full bg-soft px-4 text-sm font-bold text-ink"
                >
                  {h}
                </button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="flex justify-end">
              <div className="flex max-w-[85%] flex-col items-end gap-1.5">
                {m.image && (
                  <img
                    src={m.image}
                    alt="发给 AI 的图"
                    className="max-h-40 rounded-2xl object-cover ring-1 ring-line"
                  />
                )}
                <p className="rounded-[20px] rounded-br-md bg-tomato px-4 py-3 text-base font-medium text-white">
                  {m.text}
                </p>
              </div>
            </div>
          ) : (
            <div key={m.id} className="space-y-2">
              <ReasoningBlock text={m.reasoning} streaming={m.streaming} />
              {m.streaming ? (
                <p className="flex items-center gap-2 text-base font-medium text-dim">
                  <span
                    className="size-4 animate-spin rounded-full border-2 border-soft border-t-tomato"
                    aria-hidden
                  />
                  {m.raw ? "想好了，正在写菜谱…" : m.reasoning ? "正在琢磨怎么做…" : "AI 在想…"}
                </p>
              ) : (
                <p className="max-w-[92%] rounded-[20px] rounded-bl-md bg-soft px-4 py-3 text-base font-medium leading-relaxed">
                  {m.reply}
                </p>
              )}
              {m.dish && (
                <div className="rounded-[20px] bg-card p-4 ring-1 ring-line">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xl font-extrabold tracking-tight">{m.dish.name}</p>
                    <span
                      className="shrink-0 rounded-full px-2.5 py-1 text-xs font-bold"
                      style={{
                        backgroundColor: CAT_STYLE[m.dish.category].bg,
                        color: CAT_STYLE[m.dish.category].fg,
                      }}
                    >
                      {m.dish.category}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-medium text-dim">
                    约{m.dish.minutes}分钟 · {SPICE[m.dish.spice] ?? "不辣"}
                  </p>
                  <div className="mt-2">
                    <RecipeSteps ingredients={m.dish.ingredients} steps={m.dish.steps} />
                  </div>
                  <Btn
                    variant={published === m.dish.name ? "soft" : "leaf"}
                    disabled={publishingName !== ""}
                    onClick={() => void publish(m.dish!)}
                    className="mt-3 min-h-12 w-full py-3 text-base font-extrabold"
                  >
                    {published === m.dish.name
                      ? "已发布到菜谱"
                      : publishingName === m.dish.name
                        ? "发布中…"
                        : "发布到我家菜谱"}
                  </Btn>
                </div>
              )}
            </div>
          ),
        )}
        {error && (
          <p role="alert" className="text-base font-medium text-tomato-deep">
            {error}
          </p>
        )}
        <div ref={endRef} />
      </div>
    </Sheet>
  );
}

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
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPublished, setAiPublished] = useState("");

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
        image: f.image,
      };
      return f.id != null ? await api.updateDish({ id: f.id, ...payload }) : await api.addDish(payload);
    },
    onSuccess: () => {
      setForm(null);
      setNotice("菜谱存好了。");
    },
    onError: fail,
    onSettled: invalidate,
  });
  const addCatalog = useMutation({
    mutationFn: (c: CatalogDish) => api.addDish({ ...c, owner: myName }),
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
  /* AI 聊出来的菜谱，一键发布到当前用户名下 */
  const publishAi = async (dish: AiRecipe) => {
    await api.addDish({ ...dish, owner: myName, image: "" });
    setAiPublished(dish.name);
    setNotice(`${dish.name} 已发布到${myName}的菜谱。`);
    await invalidate();
  };

  const homeNames = new Set(data.dishes.map((d) => d.name));
  const notYet = CATALOG.filter((c) => !homeNames.has(c.name));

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
        <div className="flex shrink-0 items-center gap-2">
          <Btn
            variant="soft"
            ariaLabel="AI 帮我写菜谱"
            onClick={() => setAiOpen(true)}
            className="px-4 py-2.5 text-sm"
          >
            AI 写菜谱
          </Btn>
          <Btn
            onClick={() => {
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
                image: "",
              });
            }}
            className="px-4 py-2.5 text-base"
          >
            ＋ 加菜
          </Btn>
        </div>
      </div>

      <div className="mt-4">
        <PillGroup
          label="看谁的菜谱"
          layoutId="owner-pill"
          options={filterOptions}
          value={who}
          onChange={setWho}
          className="no-scrollbar flex-nowrap overflow-x-auto"
        />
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
          const c = CAT_STYLE[d.category];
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
                    {dishImage(d.image, d.name) ? (
                      <img
                        src={dishImage(d.image, d.name)}
                        alt={`${d.name}成品图`}
                        loading="lazy" decoding="async"
                        className="size-14 shrink-0 rounded-2xl object-cover ring-1 ring-line"
                      />
                    ) : (
                      <span
                        aria-hidden
                        className="flex size-14 shrink-0 items-center justify-center rounded-2xl text-2xl font-extrabold"
                        style={{ backgroundColor: c.bg, color: c.fg }}
                      >
                        {d.name.slice(0, 1)}
                      </span>
                    )}
                    <button
                      type="button"
                      aria-expanded={openId === d.id}
                      aria-label={`${d.name}详情`}
                      onClick={() => setOpenId(openId === d.id ? null : d.id)}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <span className="block truncate text-xl font-extrabold tracking-tight">{d.name}</span>
                      <span className="block truncate text-sm font-medium text-dim">
                        {d.category} · 约{d.minutes}分钟 · {SPICE[d.spice] ?? "不辣"}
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
                      <RecipeSteps ingredients={d.ingredients} steps={d.steps} />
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
                              image: d.image,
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

      {notYet.length > 0 && (
        <>
          <SectionHead title="家常推荐" sub="加进我家菜谱" />
          <Reveal className="mt-4">
            <div className="rounded-[24px] bg-card px-5 py-2 shadow-sm ring-1 ring-line">
              <ul>
                {notYet.map((c, idx) => (
                  <li key={c.name}>
                    {idx > 0 && <div className="border-t border-line" />}
                    <div className="flex items-center gap-3 py-3">
                      {DISH_IMAGES[c.name] ? (
                        <img
                          src={DISH_IMAGES[c.name]}
                          alt={`${c.name}成品图`}
                          loading="lazy" decoding="async"
                          className="size-11 shrink-0 rounded-xl object-cover ring-1 ring-line"
                        />
                      ) : (
                        <span
                          aria-hidden
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: CAT_STYLE[c.category].fg }}
                        />
                      )}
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
        </>
      )}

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
            <DishPhotoPicker form={form} onChange={(image) => setForm({ ...form, image })} setNotice={setNotice} />
            <div>
              <label htmlFor="dish-name" className="mb-2 block text-base font-bold">
                菜名
              </label>
              <input
                id="dish-name"
                name="dish-name"
                maxLength={30}
                placeholder="如：佳哥最爱的糖醋里脊"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={`${inputCls} text-lg ${formError ? "ring-2 ring-tomato" : ""}`}
              />
              {formError && <p className="mt-1.5 text-sm font-semibold text-tomato">{formError}</p>}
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
                name="dish-ingredients"
                maxLength={500}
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
                name="dish-steps"
                maxLength={1500}
                rows={4}
                placeholder={"肉切条腌10分钟。\n裹淀粉炸到金黄。\n番茄酱加糖熬汁，裹匀。"}
                value={form.steps}
                onChange={(e) => setForm({ ...form, steps: e.target.value })}
                className={`${inputCls} resize-none leading-relaxed`}
              />
            </div>
            <div className="flex flex-wrap items-end gap-6">
              <div>
                <label htmlFor="dish-minutes" className="mb-2 block text-base font-bold">
                  大概几分钟
                </label>
                <input
                  id="dish-minutes"
                  name="dish-minutes"
                  min={1}
                  max={600}
                  type="number"
                  value={form.minutes}
                  onChange={(e) => setForm({ ...form, minutes: Math.max(1, Number(e.target.value) || 1) })}
                  className={`${inputCls} w-24`}
                />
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
                  options={SPICE}
                  value={SPICE[form.spice] ?? "不辣"}
                  onChange={(v) => setForm({ ...form, spice: SPICE.indexOf(v) })}
                />
              </div>
            </div>
          </div>
        )}
      </Sheet>

      <AiRecipeSheet
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        myName={myName}
        onPublish={publishAi}
        published={aiPublished}
      />
    </div>
  );
}

/* ---------- 记录 ---------- */

function HistoryTab({
  data,
  reorder,
  setNotice,
}: {
  data: State;
  reorder: (o: Order) => void;
  setNotice: (s: string) => void;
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
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);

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
              {o.items.some((i) => dishImage(i.image, i.dishName)) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {o.items
                    .filter((i) => dishImage(i.image, i.dishName))
                    .map((i) => (
                      <img
                        key={i.id}
                        src={dishImage(i.image, i.dishName)}
                        alt={`${i.dishName}成品图`}
                        loading="lazy" decoding="async"
                        className="size-14 rounded-xl object-cover ring-1 ring-line"
                      />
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

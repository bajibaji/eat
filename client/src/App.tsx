import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AnimatePresence,
  motion,
  useDragControls,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  ApiError,
  api,
  auth,
  aiRecipe,
  imageForAi,
  uploadImage,
  type AiMessage,
  type AiRecipe,
  type Dish,
  type FamilyInfo,
  type Member,
  type Order,
  type Session,
  type SessionUser,
  type State,
  type Wish,
} from "./api";
import { CATALOG, RECIPE_LIBRARY, type CatalogDish } from "./catalog";
import {
  dishKey,
  matchRecipe,
  normalizeName,
  parseQuickAdd,
  quickDish,
  suggestRecipes,
  type QuickDish,
} from "./quickAdd";
import { DISH_IMAGES, dishIcon } from "./dishImages";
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

const dishImageCache = new Map<string, string | undefined>();
function dishImage(image: string | undefined, name: string): string | undefined {
  if (image) return image;
  if (dishImageCache.has(name)) return dishImageCache.get(name);
  let url = DISH_IMAGES[name];
  if (!url) {
    const hit = matchRecipe(name);
    if (hit) url = DISH_IMAGES[hit.recipe.name];
  }
  dishImageCache.set(name, url);
  return url;
}
const SPICE = ["不辣", "微辣", "中辣", "很辣"];
const CATALOG_NAMES = new Set(CATALOG.map((c) => c.name));
const MEALS: Meal[] = ["早餐", "午餐", "晚餐"];
const ALL_TABS: Tab[] = ["点菜", "待做", "菜谱", "记录"];


const CAT_STYLE: Record<Category, { bg: string; fg: string }> = {
  荤菜: { bg: "var(--cat-meat-bg)", fg: "var(--cat-meat-fg)" },
  素菜: { bg: "var(--cat-veg-bg)", fg: "var(--cat-veg-fg)" },
  汤: { bg: "var(--cat-soup-bg)", fg: "var(--cat-soup-fg)" },
  主食: { bg: "var(--cat-staple-bg)", fg: "var(--cat-staple-fg)" },
  凉菜: { bg: "var(--cat-cold-bg)", fg: "var(--cat-cold-fg)" },
};

type CartItem = {
  key: string;
  dishId: number;
  name: string;
  qty: number;
  note: string;
  minutes: number | null;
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

function belongsTo(d: Dish, m: { id: number; name: string }): boolean {
  return d.ownerId === m.id || (d.ownerId == null && d.owner === m.name);
}
function groupByOwner(
  dishes: Dish[],
  members: Member[],
): { key: string; title: string; subtitle?: string; list: Dish[] }[] {
  const groups: { key: string; title: string; subtitle?: string; list: Dish[] }[] = [];
  for (const m of members) {
    const list = dishes.filter((d) => belongsTo(d, m));
    if (list.length > 0) groups.push({ key: `m-${m.id}`, title: `${m.name}的菜谱`, list });
  }
  const rest = dishes.filter((d) => !members.some((m) => belongsTo(d, m)));
  if (rest.length > 0) groups.push({ key: "rest", title: "还没分人的菜", list: rest });
  return groups;
}


const springTap = { type: "spring", stiffness: 500, damping: 28 } as const;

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
  labelOf,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  layoutId: string;
  className?: string;
  labelOf?: (opt: T) => string;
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
            <span className="relative">{labelOf ? labelOf(opt) : opt}</span>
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
  const dragControls = useDragControls();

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
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 90 || info.velocity.y > 600) onClose();
            }}
            className={`absolute inset-x-0 bottom-0 mx-auto flex max-h-[92dvh] max-w-[430px] flex-col rounded-t-[28px] bg-card shadow-2xl ${panelClassName}`}
          >
            <div
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest("button")) return;
                dragControls.start(e);
              }}
              className="flex shrink-0 touch-none items-center justify-between px-5 pt-3"
            >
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


export function App() {
  const queryClient = useQueryClient();
  const meQuery = useQuery({ queryKey: ["me"], queryFn: () => auth.me(), staleTime: 30_000, retry: false });

  useEffect(() => {
    const onUnauthorized = () => void queryClient.invalidateQueries({ queryKey: ["me"] });
    window.addEventListener("eat:unauthorized", onUnauthorized);
    return () => window.removeEventListener("eat:unauthorized", onUnauthorized);
  }, [queryClient]);

  if (meQuery.isPending) return <SplashScreen />;
  if (meQuery.isError) {
    return <SplashScreen message="没连上服务器，检查一下网络。" onRetry={() => void meQuery.refetch()} />;
  }
  const boot = meQuery.data;
  if (!boot.session) {
    return <AuthScreen needsSetup={boot.needsSetup} onAuthed={() => void meQuery.refetch()} />;
  }
  if (!boot.session.family) {
    return <FamilyGate onChanged={() => void meQuery.refetch()} onLoggedOut={() => void meQuery.refetch()} />;
  }
  return <Main session={boot.session} />;
}

function SplashScreen({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-[430px] flex-col items-center justify-center gap-4 bg-cream px-6 text-ink shadow-[0_0_0_1px_var(--line),0_0_64px_rgba(30,16,54,0.22)]">
      <SafeAreaTopScrim backgroundColor="var(--cream)" />
      <div className="flex size-16 items-center justify-center rounded-[22px] bg-tomato text-3xl font-extrabold text-white shadow-[0_16px_36px_-12px_rgba(108,43,217,0.7)]">
        饭
      </div>
      {message ? (
        <>
          <p className="text-base font-medium text-dim">{message}</p>
          {onRetry && (
            <Btn onClick={onRetry} className="min-h-11 px-6 py-2.5 text-base">
              再试一次
            </Btn>
          )}
        </>
      ) : (
        <p className="text-base font-medium text-dim">翻菜单中…</p>
      )}
    </div>
  );
}

function Main({ session }: { session: Session }) {
  const queryClient = useQueryClient();
  const state = useQuery({ queryKey: ["state", session.user.id], queryFn: () => api.getState() });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const refreshAll = () => {
    void invalidate();
    void queryClient.invalidateQueries({ queryKey: ["me"] });
  };
  const reduce = useReducedMotion();


  const [meOpen, setMeOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const unseenUpdates = useMemo(() => {
    const seen = localStorage.getItem("announcement-seen");
    const idx = UPDATES.findIndex((u) => u.version === seen);
    const list = idx >= 0 ? UPDATES.slice(idx + 1) : seen ? UPDATES.slice(-1) : UPDATES;
    return list.slice(-2);
  }, []);
  const [announceOpen, setAnnounceOpen] = useState(unseenUpdates.length > 0);
  const closeAnnouncement = () => {
    localStorage.setItem("announcement-seen", LATEST_VERSION);
    setAnnounceOpen(false);
  };

  const data = state.data;
  const members = data?.members ?? session.members;
  const family = data?.family ?? session.family;
  const meUser = data?.user ?? session.user;
  const myName = meUser.name;

  const [tab, setTab] = useState<Tab>("点菜");
  const [notice, setNotice] = useState("");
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
        })),
      }),
    onSuccess: () => {
      const placedLabel = `${dateLabel(mealDate)}${meal}`;
      setCart([]);
      setOrderNote("");
      setSheetOpen(false);
      setMealDate(dateStr(new Date()));
      setMeal(defaultMeal());
      setTab("待做");
      setNotice(`点好了，${placedLabel}，等家人回应。`);
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "没存上，检查一下再试一次。"),
    onSettled: invalidate,
  });

  useEffect(() => {
    const raf = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => cancelAnimationFrame(raf);
  }, [tab, data]);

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

  const awaitingMe = useMemo(
    () =>
      pending.reduce((sum, o) => {
        let n = sum;
        for (const it of o.items) {
          if (it.done || it.cook) continue;
          const mine =
            it.ownerId === meUser.id || (it.ownerId == null && it.owner !== "" && it.owner === meUser.name);
          if (!it.declined && mine) n += 1;
          else if (it.declined && !mine) n += 1;
        }
        return n;
      }, 0),
    [pending, meUser],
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
  const cartCooks = useMemo(() => {
    const byCook = new Map<string, number>();
    let waiting = 0;
    for (const c of cart) {
      const dish = (data?.dishes ?? []).find((d) => d.id === c.dishId);
      const cook = dish
        ? members.find((m) =>
            dish.ownerId != null ? m.id === dish.ownerId : dish.owner !== "" && m.name === dish.owner,
          )
        : undefined;
      if (cook) byCook.set(cook.name, (byCook.get(cook.name) ?? 0) + c.qty);
      else waiting += c.qty;
    }
    const parts = [...byCook.entries()].map(
      ([name, n]) => `${name === myName ? "你" : name}做 ${n} 道`,
    );
    if (waiting > 0) parts.push(`等接手 ${waiting} 道`);
    return parts.join(" · ");
  }, [cart, data, members, myName]);
  const cartOwnerLabel = (c: CartItem) => {
    const dish = (data?.dishes ?? []).find((d) => d.id === c.dishId);
    const cook = dish
      ? members.find((m) =>
          dish.ownerId != null ? m.id === dish.ownerId : dish.owner !== "" && m.name === dish.owner,
        )
      : undefined;
    if (!cook) return "还没分人，等接手";
    return cook.name === myName ? "你的拿手菜" : `${cook.name}的拿手菜`;
  };

  return (
    <div className="relative mx-auto min-h-dvh w-full max-w-[430px] bg-cream text-ink shadow-[0_0_0_1px_var(--line),0_0_64px_rgba(30,16,54,0.22)]">
      <SafeAreaTopScrim backgroundColor="var(--cream)" />

      <header className="mx-auto max-w-[430px] px-4 pt-4">
        <div className="flex items-center justify-between gap-2">
          <motion.button
            type="button"
            onClick={() => setMeOpen(true)}
            aria-label={`我的：${myName}，点开看家庭和账号设置`}
            whileTap={{ scale: 0.96 }}
            transition={springTap}
            className="flex min-h-12 min-w-0 cursor-pointer items-center gap-2 rounded-full bg-card py-1 pl-1 pr-3 shadow-sm ring-1 ring-line"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-tomato text-lg font-extrabold text-white">
              {myName.slice(0, 1)}
            </span>
            <span className="flex min-w-0 flex-col items-start leading-tight">
              <span className="max-w-[7.5rem] truncate text-base font-extrabold">{myName}</span>
              <span className="max-w-[7.5rem] truncate text-xs font-medium text-dim">
                {family?.name ?? ""}
              </span>
            </span>
            <span aria-hidden className="shrink-0 text-base leading-none text-dim">
              ⌄
            </span>
          </motion.button>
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
                  members={members}
                  me={meUser}
                  pending={pending}
                  cart={cart}
                  addToCart={addToCart}
                  setQty={setQty}
                  goPending={() => setTab("待做")}
                  setNotice={setNotice}
                />
              )}
              {tab === "待做" && (
                <PendingTab orders={pending} me={meUser} goOrder={() => setTab("点菜")} setNotice={setNotice} />
              )}
              {tab === "菜谱" && (
                <RecipesTab
                  data={data}
                  members={members}
                  me={meUser}
                  setNotice={setNotice}
                  onKeyChanged={refreshAll}
                />
              )}
              {tab === "记录" && (
                <HistoryTab
                  data={data}
                  setNotice={setNotice}
                  reorder={(order) => {
                    const byId = new Map(data.dishes.map((d) => [d.id, d]));
                    const again = order.items.flatMap((it) => {
                      const d = it.dishId != null ? byId.get(it.dishId) : undefined;
                      return d
                        ? [
                            {
                              key: `dish-${d.id}`,
                              dishId: d.id,
                              name: d.name,
                              qty: it.qty,
                              note: it.note,
                              minutes: d.minutes,
                            },
                          ]
                        : [];
                    });
                    if (again.length === 0) {
                      setNotice("这单里的菜已经不在家里菜谱里了，重新挑几道吧。");
                      return;
                    }
                    setCart(again);
                    setTab("点菜");
                    setSheetOpen(true);
                  }}
                />
              )}
          </div>
        )}
      </main>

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
                    {t === "待做" && awaitingMe > 0 && (
                      <span
                        aria-label={`有 ${awaitingMe} 道菜等你回应或接手`}
                        className="flex size-5 items-center justify-center rounded-full bg-amber text-xs font-extrabold text-white"
                      >
                        {awaitingMe}
                      </span>
                    )}
                    {t === "待做" && awaitingMe === 0 && pending.length > 0 && (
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
              <span className="ml-2 text-sm font-medium text-dim">菜谱主人会看到，家人也能接手</span>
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
                    <span className="min-w-0">
                      <span className="block truncate text-lg font-extrabold">{c.name}</span>
                      <span className="block text-sm font-semibold text-dim">{cartOwnerLabel(c)}</span>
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

          {cart.length > 0 && cartCooks && (
            <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold leading-relaxed">
              这顿谁做：{cartCooks}
            </p>
          )}
          {members.some((m) => m.tasteNote) && (
            <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold leading-relaxed">
              家人口味提醒：{members.filter((m) => m.tasteNote).map((m) => `${m.name} ${m.tasteNote}`).join("；")}
            </p>
          )}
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

      <MeSheet
        open={meOpen}
        onClose={() => setMeOpen(false)}
        me={meUser}
        family={family}
        members={members}
        setNotice={setNotice}
        onChanged={refreshAll}
        onLogout={async () => {
          await auth.logout();
          queryClient.removeQueries({ queryKey: ["state"] });
          void queryClient.invalidateQueries({ queryKey: ["me"] });
        }}
      />

      <FeedbackSheet open={feedbackOpen} onClose={() => setFeedbackOpen(false)} page={tab} />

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

const primaryBtnCls =
  "flex h-14 w-full cursor-pointer items-center justify-center rounded-full bg-tomato text-lg font-extrabold text-white shadow-[0_10px_24px_-10px_rgba(108,43,217,0.7)] transition-opacity disabled:cursor-not-allowed disabled:opacity-50";

function AuthScreen({ needsSetup, onAuthed }: { needsSetup: boolean; onAuthed: () => void }) {
  const [mode, setMode] = useState<"login" | "register">(needsSetup ? "register" : "login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [familyMode, setFamilyMode] = useState<"join" | "create">("join");
  const [familyName, setFamilyName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (busy) return;
    setError("");
    if (!username.trim() || !password) {
      setError("用户名和密码都要填。");
      return;
    }
    if (mode === "register") {
      if (!name.trim()) {
        setError("写一下家里怎么称呼你，比如：佳哥。");
        return;
      }
      if (password.length < 6) {
        setError("密码至少 6 位。");
        return;
      }
      if (!needsSetup) {
        if (familyMode === "join" && !inviteCode.trim()) {
          setError("填一下家庭码（问家里的站长要）。");
          return;
        }
        if (familyMode === "create" && !familyName.trim()) {
          setError("给新家庭起个名字。");
          return;
        }
      }
    }
    setBusy(true);
    try {
      if (mode === "login") {
        await auth.login(username.trim(), password);
      } else {
        await auth.register({
          username: username.trim(),
          password,
          name: name.trim(),
          ...(needsSetup
            ? {}
            : {
                familyMode,
                familyName: familyName.trim(),
                inviteCode: inviteCode.trim().toUpperCase(),
              }),
        });
      }
      onAuthed();
    } catch (e) {
      setError(e instanceof Error ? e.message : "没连上，稍后再试。");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-cream text-ink shadow-[0_0_0_1px_var(--line),0_0_64px_rgba(30,16,54,0.22)]">
      <SafeAreaTopScrim backgroundColor="var(--cream)" />
      <main className="flex flex-1 flex-col px-5 pb-10 pt-10">
        <div className="mx-auto flex size-16 items-center justify-center rounded-[22px] bg-tomato text-3xl font-extrabold text-white shadow-[0_16px_36px_-12px_rgba(108,43,217,0.7)]">
          饭
        </div>
        <h1 className="mt-4 text-center text-3xl font-extrabold tracking-tight">家庭点餐</h1>
        <p className="mt-1.5 text-center text-base font-medium text-dim">菜谱按人分，谁有空谁做。</p>

        <div className="mt-6 rounded-[28px] bg-card p-5 shadow-sm ring-1 ring-line">
          <div className="flex rounded-full bg-soft p-1" role="group" aria-label="登录还是注册">
            {(
              [
                ["login", "登录"],
                ["register", "注册"],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                aria-pressed={mode === v}
                onClick={() => {
                  setMode(v);
                  setError("");
                }}
                className={`flex-1 cursor-pointer rounded-full py-2.5 text-base font-bold transition-colors ${
                  mode === v ? "bg-tomato text-white" : "text-dim"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {needsSetup && mode === "register" && (
            <div className="mt-4 rounded-2xl bg-soft px-4 py-3 text-sm font-medium leading-relaxed text-ink">
              第一次使用：注册的第一个账号就是
              <span className="font-extrabold text-tomato">站长</span>
              ，自动建好家庭并接管现有的菜谱和点单；以后家人注册时填家庭码加入。
            </div>
          )}

          <form
            className="mt-4 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <div>
              <label htmlFor="auth-username" className="mb-1.5 block text-base font-bold">
                用户名
              </label>
              <input
                id="auth-username"
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="登录用，2-20 位"
                maxLength={20}
                className={inputCls}
              />
            </div>
            {mode === "register" && (
              <div>
                <label htmlFor="auth-name" className="mb-1.5 block text-base font-bold">
                  家里怎么称呼你
                </label>
                <input
                  id="auth-name"
                  name="nickname"
                  autoComplete="nickname"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="如：佳哥"
                  maxLength={12}
                  className={inputCls}
                />
              </div>
            )}
            <div>
              <label htmlFor="auth-password" className="mb-1.5 block text-base font-bold">
                密码
              </label>
              <input
                id="auth-password"
                name="password"
                type="password"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "register" ? "至少 6 位" : "输入密码"}
                maxLength={100}
                className={inputCls}
              />
            </div>

            {mode === "register" && !needsSetup && (
              <div>
                <p className="mb-1.5 text-base font-bold">家庭</p>
                <div className="flex rounded-full bg-soft p-1" role="group" aria-label="加入还是创建家庭">
                  {(
                    [
                      ["join", "加入已有家庭"],
                      ["create", "创建新家庭"],
                    ] as const
                  ).map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={familyMode === v}
                      onClick={() => setFamilyMode(v)}
                      className={`flex-1 cursor-pointer rounded-full py-2.5 text-sm font-bold transition-colors ${
                        familyMode === v ? "bg-tomato text-white" : "text-dim"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="mt-2.5">
                  {familyMode === "join" ? (
                    <input
                      aria-label="家庭码"
                      name="invite-code"
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                      placeholder="家庭码（问站长要）"
                      maxLength={8}
                      className={`${inputCls} uppercase tracking-[0.2em]`}
                    />
                  ) : (
                    <input
                      aria-label="新家庭的名字"
                      value={familyName}
                      onChange={(e) => setFamilyName(e.target.value)}
                      placeholder="给新家庭起个名，如：卷哥的家"
                      maxLength={20}
                      className={inputCls}
                    />
                  )}
                </div>
              </div>
            )}

            {error && (
              <p role="alert" className="text-base font-medium text-tomato-deep">
                {error}
              </p>
            )}

            <button type="submit" disabled={busy} className={primaryBtnCls}>
              {busy
                ? "稍等…"
                : mode === "login"
                  ? "登录"
                  : needsSetup
                    ? "注册，成为站长"
                    : familyMode === "create"
                      ? "注册并创建家庭"
                      : "注册并加入家庭"}
            </button>
          </form>
        </div>

        <p className="mt-4 text-center text-sm font-medium text-dim">
          {mode === "login"
            ? "还没有账号？点上面的「注册」，第一个注册的人自动成为站长。"
            : "登录状态会记在这台设备上，30 天内不用重新输。"}
        </p>
      </main>
    </div>
  );
}

function FamilyGate({ onChanged, onLoggedOut }: { onChanged: () => void; onLoggedOut: () => void }) {
  const [mode, setMode] = useState<"join" | "create">("join");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (busy) return;
    setError("");
    if (mode === "join" && !code.trim()) {
      setError("填一下家庭码。");
      return;
    }
    if (mode === "create" && !name.trim()) {
      setError("给家庭起个名字。");
      return;
    }
    setBusy(true);
    try {
      if (mode === "join") await api.joinFamily({ code: code.trim().toUpperCase() });
      else await api.createFamily({ name: name.trim() });
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "没成功，再试一次。");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-cream text-ink shadow-[0_0_0_1px_var(--line),0_0_64px_rgba(30,16,54,0.22)]">
      <SafeAreaTopScrim backgroundColor="var(--cream)" />
      <main className="flex flex-1 flex-col px-5 pb-10 pt-12">
        <div className="mx-auto flex size-14 items-center justify-center rounded-[20px] bg-tomato text-2xl font-extrabold text-white shadow-[0_16px_36px_-12px_rgba(108,43,217,0.7)]">
          家
        </div>
        <h1 className="mt-4 text-center text-2xl font-extrabold tracking-tight">你还没进家庭</h1>
        <p className="mt-2 text-center text-base font-medium leading-relaxed text-dim">
          填家庭码加入家人的家庭，或者自己建一个新家庭。
        </p>
        <div className="mt-6 rounded-[28px] bg-card p-5 shadow-sm ring-1 ring-line">
          <div className="flex rounded-full bg-soft p-1" role="group" aria-label="加入还是创建家庭">
            {(
              [
                ["join", "加入已有家庭"],
                ["create", "创建新家庭"],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                aria-pressed={mode === v}
                onClick={() => {
                  setMode(v);
                  setError("");
                }}
                className={`flex-1 cursor-pointer rounded-full py-2.5 text-sm font-bold transition-colors ${
                  mode === v ? "bg-tomato text-white" : "text-dim"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="mt-4">
            {mode === "join" ? (
              <input
                aria-label="家庭码"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="家庭码（问站长要）"
                maxLength={8}
                className={`${inputCls} uppercase tracking-[0.2em]`}
              />
            ) : (
              <input
                aria-label="新家庭的名字"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="给新家庭起个名"
                maxLength={20}
                className={inputCls}
              />
            )}
          </div>
          {error && (
            <p role="alert" className="mt-3 text-base font-medium text-tomato-deep">
              {error}
            </p>
          )}
          <button type="button" onClick={() => void submit()} disabled={busy} className={`${primaryBtnCls} mt-4`}>
            {busy ? "稍等…" : mode === "join" ? "加入家庭" : "创建家庭"}
          </button>
        </div>
        <button
          type="button"
          onClick={async () => {
            await auth.logout();
            onLoggedOut();
          }}
          className="mx-auto mt-5 min-h-11 cursor-pointer px-4 text-base font-bold text-dim"
        >
          退出登录
        </button>
      </main>
    </div>
  );
}

function MeSheet({
  open,
  onClose,
  me,
  family,
  members,
  setNotice,
  onChanged,
  onLogout,
}: {
  open: boolean;
  onClose: () => void;
  me: SessionUser;
  family: FamilyInfo | null;
  members: Member[];
  setNotice: (s: string) => void;
  onChanged: () => void;
  onLogout: () => void | Promise<void>;
}) {
  const [nameDraft, setNameDraft] = useState(me.name);
  const [tasteDraft, setTasteDraft] = useState(me.tasteNote ?? "");
  const [keyDraft, setKeyDraft] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<number | null>(null);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNameDraft(me.name);
    setTasteDraft(me.tasteNote ?? "");
    setKeyDraft("");
    setSavingKey(false);
    setConfirmRemove(null);
    setConfirmRegen(false);
    setConfirmLeave(false);
    setConfirmLogout(false);
  }, [open, me.name, me.tasteNote]);

  const run = async (fn: () => Promise<unknown>, okMsg: string) => {
    try {
      await fn();
      setNotice(okMsg);
      onChanged();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "没成功，再试一次。");
    }
  };

  const saveName = () => {
    const n = nameDraft.trim();
    if (!n || n === me.name) return;
    void run(() => api.updateMe({ name: n }), `改好了，现在叫「${n}」。`);
  };

  const saveKey = async () => {
    const key = keyDraft.trim();
    if (key.length < 8 || savingKey) return;
    setSavingKey(true);
    try {
      const r = await api.setAiKey({ key });
      setKeyDraft("");
      setNotice(`Key 存好了${r.aiKeyHint ? `（${r.aiKeyHint}）` : ""}，AI 写菜谱会用你自己的额度。`);
      onChanged();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "没存上，再试一次。");
    } finally {
      setSavingKey(false);
    }
  };

  const copyCode = async () => {
    if (!family) return;
    try {
      await navigator.clipboard.writeText(family.inviteCode);
      setNotice("家庭码复制好了，发给家人注册时填上。");
    } catch {
      setNotice(`家庭码：${family.inviteCode}`);
    }
  };

  const roleTag = (m: Member) => (
    <>
      {m.isSiteOwner && (
        <span className="shrink-0 rounded-full bg-[var(--cat-staple-bg)] px-2 py-0.5 text-xs font-bold text-[var(--cat-staple-fg)]">
          站长
        </span>
      )}
      {m.isOwner && (
        <span className="shrink-0 rounded-full bg-[var(--cat-meat-bg)] px-2 py-0.5 text-xs font-bold text-[var(--cat-meat-fg)]">
          家庭主
        </span>
      )}
      {m.isMe && (
        <span className="shrink-0 rounded-full bg-soft px-2 py-0.5 text-xs font-bold text-dim">我</span>
      )}
    </>
  );

  return (
    <Sheet open={open} onClose={onClose} title="我的">
      <div className="space-y-7">
        <section>
          <h3 className="text-lg font-extrabold tracking-tight">账号</h3>
          <p className="mt-0.5 text-sm font-medium text-dim">登录名 @{me.username}</p>
          <div className="mt-3 flex gap-2">
            <input
              aria-label="家里怎么称呼我"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              maxLength={12}
              placeholder="家里怎么称呼你"
              className={`${inputCls} min-w-0 flex-1`}
            />
            <Btn
              disabled={nameDraft.trim() === "" || nameDraft.trim() === me.name}
              onClick={saveName}
              className="shrink-0 px-5 py-3"
            >
              改名
            </Btn>
          </div>
          <p className="mt-1.5 text-sm font-medium text-dim">改名字后，你名下的菜谱和点单也跟着改。</p>
          <div className="mt-4 flex gap-2">
            <input
              aria-label="我的口味和忌口"
              value={tasteDraft}
              onChange={(e) => setTasteDraft(e.target.value)}
              maxLength={60}
              placeholder="口味/忌口：不吃香菜、花生过敏、少辣"
              className={`${inputCls} min-w-0 flex-1`}
            />
            <Btn
              disabled={tasteDraft.trim() === (me.tasteNote ?? "")}
              onClick={() => void run(() => api.updateMe({ name: me.name, tasteNote: tasteDraft.trim() }), "口味忌口存好了，家人点菜时能看到。")}
              className="shrink-0 px-5 py-3"
            >
              保存
            </Btn>
          </div>
          <p className="mt-1.5 text-sm font-medium text-dim">写清不吃啥、过敏啥，家人下单前会看到提醒。清空保存就是没有忌口。</p>
        </section>

        {family && (
          <section>
            <h3 className="text-lg font-extrabold tracking-tight">家庭</h3>
            <div className="mt-3 rounded-[20px] bg-soft p-4">
              <p className="text-base font-extrabold">{family.name}</p>
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-dim">家庭码（家人注册时填它加入）</p>
                  <p className="text-lg font-extrabold tracking-[0.25em] text-tomato">{family.inviteCode}</p>
                </div>
                <Btn variant="outline" onClick={() => void copyCode()} className="min-h-11 shrink-0 px-4 py-2 text-sm">
                  复制
                </Btn>
              </div>
              {family.isOwner && (
                <div className="mt-1">
                  {confirmRegen ? (
                    <div className="flex items-center gap-2">
                      <Btn
                        variant="danger-soft"
                        className="min-h-11 px-4 py-2 text-sm"
                        onClick={() => {
                          setConfirmRegen(false);
                          void run(() => api.regenerateInvite(), "家庭码换新了，旧码作废。");
                        }}
                      >
                        真换？旧码会作废
                      </Btn>
                      <Btn variant="ghost" className="min-h-11 px-3 py-2 text-sm text-dim" onClick={() => setConfirmRegen(false)}>
                        算了
                      </Btn>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRegen(true)}
                      className="min-h-11 cursor-pointer text-sm font-bold text-dim"
                    >
                      换个新家庭码（旧码作废）
                    </button>
                  )}
                </div>
              )}
            </div>

            <ul className="mt-3 space-y-2">
              <li className="text-sm font-bold text-dim">家庭成员 · {members.length} 人</li>
              {members.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center gap-2 rounded-2xl bg-card px-3 py-2 ring-1 ring-line"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-soft text-base font-extrabold text-tomato">
                    {m.name.slice(0, 1)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-bold">{m.name}</span>
                    {m.tasteNote && <span className="block truncate text-sm font-medium text-dim">{m.tasteNote}</span>}
                  </span>
                  {roleTag(m)}
                  {family.isOwner && !m.isMe && (
                    confirmRemove === m.id ? (
                      <Btn
                        variant="danger-soft"
                        className="min-h-11 shrink-0 px-4 py-2 text-sm"
                        onClick={() => {
                          setConfirmRemove(null);
                          void run(() => api.removeMember({ memberId: m.id }), `「${m.name}」移出家庭了，菜谱还留在家里。`);
                        }}
                      >
                        真移？
                      </Btn>
                    ) : (
                      <Btn
                        variant="ghost"
                        ariaLabel={`把${m.name}移出家庭`}
                        className="min-h-11 shrink-0 px-3 py-2 text-sm text-dim"
                        onClick={() => setConfirmRemove(m.id)}
                      >
                        移出
                      </Btn>
                    )
                  )}
                </li>
              ))}
            </ul>

            {!family.isOwner && (
              <div className="mt-2">
                {confirmLeave ? (
                  <div className="flex items-center gap-2">
                    <Btn
                      variant="danger-soft"
                      className="min-h-11 px-4 py-2 text-sm"
                      onClick={() => {
                        setConfirmLeave(false);
                        void run(() => api.leaveFamily(), "你退出这个家庭了。");
                      }}
                    >
                      真退出？
                    </Btn>
                    <Btn variant="ghost" className="min-h-11 px-3 py-2 text-sm text-dim" onClick={() => setConfirmLeave(false)}>
                      算了
                    </Btn>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmLeave(true)}
                    className="min-h-11 cursor-pointer text-sm font-bold text-dim"
                  >
                    退出这个家庭
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        <section>
          <h3 className="text-lg font-extrabold tracking-tight">AI 写菜谱</h3>
          {me.isSiteOwner ? (
            <p className="mt-2 rounded-2xl bg-soft px-4 py-3 text-sm font-medium leading-relaxed text-ink">
              你是站长：AI 菜谱用 Cloudflare 里部署的 DeepSeek 密钥，token 费用记在站长自己的账上。
              家里其他成员要用 AI，得填他们自己的 Key，不会花你的额度。
            </p>
          ) : (
            <>
              <p className="mt-2 text-sm font-medium leading-relaxed text-dim">
                站长的 DeepSeek 额度只给站长本人用。想用 AI 写菜谱，填你自己的 DeepSeek API Key（花你自己的额度）；
                不填就不用 AI，其他功能照常用。
              </p>
              {me.hasAiKey && (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-soft px-4 py-2.5">
                  <span className="text-base font-bold">已填自己的 Key（{me.aiKeyHint || "已保存"}）</span>
                  <Btn
                    variant="ghost"
                    className="min-h-11 shrink-0 px-3 py-2 text-sm text-dim"
                    onClick={() => void run(() => api.setAiKey({ key: "" }), "自己的 Key 清除好了。")}
                  >
                    清除
                  </Btn>
                </div>
              )}
              <div className="mt-3 flex gap-2">
                <input
                  aria-label="我的 DeepSeek API Key"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  placeholder="sk-… 粘贴你自己的 Key"
                  maxLength={200}
                  className={`${inputCls} min-w-0 flex-1`}
                />
                <Btn
                  disabled={keyDraft.trim().length < 8 || savingKey}
                  onClick={() => void saveKey()}
                  className="shrink-0 px-5 py-3"
                >
                  {savingKey ? "存着…" : "保存"}
                </Btn>
              </div>
              <p className="mt-1.5 text-xs font-medium text-dim">
                Key 加密存在本站数据库里，只用来替你调 AI；到 DeepSeek 开放平台就能创建。
              </p>
            </>
          )}
        </section>

        <section className="pb-2">
          {confirmLogout ? (
            <div className="flex gap-2">
              <Btn
                variant="danger-soft"
                className="h-12 flex-1 py-3 text-base"
                onClick={() => {
                  setConfirmLogout(false);
                  void onLogout();
                }}
              >
                真退出登录？
              </Btn>
              <Btn variant="soft" className="h-12 px-5 py-3 text-base" onClick={() => setConfirmLogout(false)}>
                算了
              </Btn>
            </div>
          ) : (
            <Btn variant="soft" onClick={() => setConfirmLogout(true)} className="h-12 w-full py-3 text-base">
              退出登录
            </Btn>
          )}
        </section>
      </div>
    </Sheet>
  );
}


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
            className="relative block h-28 w-full cursor-pointer overflow-hidden text-left"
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
              <span
                aria-hidden
                className="absolute inset-0 flex items-center justify-center text-6xl"
                style={{ filter: "saturate(0.9)" }}
              >
                {dishIcon(name, category)}
              </span>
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
            <div className="flex items-start justify-between gap-1">
              <button
                type="button"
                aria-expanded={open}
                aria-label={`${name}做法`}
                onClick={onToggleOpen}
                className="min-w-0 flex-1 cursor-pointer text-left"
              >
                <span
                  className={`block font-extrabold leading-tight tracking-tight ${
                    name.length > 6 ? "text-lg" : "text-xl"
                  }`}
                >
                  {name}
                </span>
                <span className="mt-1 block text-sm font-medium text-dim">
                  {category}
                  {minutes > 0 ? ` · 约${minutes}分钟` : ""}
                  {extraMeta ? ` · ${extraMeta}` : ""}
                </span>
                {ingredients && (
                  <span className="mt-1 line-clamp-2 block text-sm leading-snug text-dim">{ingredients}</span>
                )}
              </button>
              <motion.button
                type="button"
                aria-expanded={open}
                aria-label={open ? `收起${name}做法` : `展开${name}做法`}
                onClick={onToggleOpen}
                whileTap={{ scale: 0.9 }}
                transition={springTap}
                className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-soft text-base font-bold text-tomato"
              >
                <span aria-hidden className={`inline-block transition-transform ${open ? "rotate-180" : ""}`}>
                  ▾
                </span>
              </motion.button>
            </div>

            <Expand open={open}>
              <div className="mt-3 border-t border-line pt-3">
                <RecipeSteps ingredients={ingredients} steps={steps} />
              </div>
            </Expand>

            <div className="mt-auto pt-3">
              {qty > 0 ? (
                <motion.div
                  key="stepper"
                  initial={{ scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ type: "spring", stiffness: 460, damping: 26 }}
                  className="flex items-center justify-between gap-1 rounded-full bg-soft p-1"
                >
                  <Btn
                    variant="outline"
                    ariaLabel={`${name}少一份`}
                    onClick={() => onQty(qty - 1)}
                    className="size-11 shrink-0 text-lg"
                  >
                    −
                  </Btn>
                  <span className="text-base font-extrabold">已点 {qty}</span>
                  <Btn
                    ariaLabel={`${name}多一份`}
                    onClick={() => onQty(Math.min(9, qty + 1))}
                    className="size-11 shrink-0 text-lg"
                  >
                    ＋
                  </Btn>
                </motion.div>
              ) : (
                <motion.div
                  key="add"
                  initial={{ scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ type: "spring", stiffness: 460, damping: 26 }}
                >
                  <Btn ariaLabel={`点${name}`} onClick={onAdd} className="min-h-12 w-full py-2.5 text-base">
                    ＋ 点它
                  </Btn>
                </motion.div>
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
  members,
  me,
  pending,
  cart,
  addToCart,
  setQty,
  goPending,
  setNotice,
}: {
  data: State;
  members: Member[];
  me: SessionUser;
  pending: Order[];
  cart: CartItem[];
  addToCart: (item: Omit<CartItem, "qty" | "note">) => void;
  setQty: (key: string, qty: number) => void;
  goPending: () => void;
  setNotice: (s: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<"全部" | "收藏" | Category>("全部");
  const [orderSpice, setOrderSpice] = useState<"全部" | "不辣或微辣" | "中辣以上">("全部");
  const [orderQuick, setOrderQuick] = useState<"全部" | "30分钟内" | "超过30分钟">("全部");
  const [orderRecent, setOrderRecent] = useState<"全部" | "近7天吃过" | "7天没吃过">("全部");
  const [orderOften, setOrderOften] = useState<"全部" | "常点的" | "不常点的">("全部");
  const [orderTried, setOrderTried] = useState<"全部" | "点过的" | "还没被点过">("全部");
  const [orderPhoto, setOrderPhoto] = useState<"全部" | "有照片" | "没照片">("全部");
  const [orderSteps, setOrderSteps] = useState<"全部" | "有做法" | "没写做法">("全部");
  const [orderIngredients, setOrderIngredients] = useState<"全部" | "有食材" | "没写食材">("全部");
  const [orderFavorite, setOrderFavorite] = useState<"全部" | "我收藏的" | "没收藏">("全部");
  const [orderMinutes, setOrderMinutes] = useState<"全部" | "有用时" | "没写用时">("全部");
  const [orderSpiceMarked, setOrderSpiceMarked] = useState<"全部" | "标了辣度" | "没标辣度">("全部");
  const [orderComplete, setOrderComplete] = useState<"全部" | "信息齐了" | "还缺信息">("全部");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [freeName, setFreeName] = useState("");
  const [freeNote, setFreeNote] = useState("");
  const [wishQuery, setWishQuery] = useState("");
  const [wishWho, setWishWho] = useState("全部");
  const [wishCat, setWishCat] = useState("全部");
  const [wishReady, setWishReady] = useState("全部");
  const [wishWait, setWishWait] = useState("全部");
  const [wishNote, setWishNote] = useState("全部");
  const [recBatch, setRecBatch] = useState(0);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const reduce = useReducedMotion();
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const addWish = useMutation({
    mutationFn: (w: { name: string; category: Category; note?: string }) => api.addWish(w),
    onSuccess: (r, w) =>
      setNotice(r.existed ? `「${w.name}」已经在想吃清单里了。` : `已加入想吃清单：${w.name}，等家人认领。`),
    onError: (e) => setNotice(e instanceof Error ? e.message : "没加上，再试一次。"),
    onSettled: invalidate,
  });
  const claimWish = useMutation({
    mutationFn: (w: Wish) => api.claimWish({ id: w.id }),
    onSuccess: (_r, w) => setNotice(`已收进你的拿手菜：${w.name}，家人可以点了。`),
    onError: (e) => setNotice(e instanceof Error ? e.message : "没存上，再试一次。"),
    onSettled: invalidate,
  });
  const delWish = useMutation({
    mutationFn: (w: Wish) => api.deleteWish({ id: w.id }),
    onSuccess: (_r, w) => setNotice(`已从想吃清单删掉：${w.name}。`),
    onError: (e) => setNotice(e instanceof Error ? e.message : "没删掉，再试一次。"),
    onSettled: invalidate,
  });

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

  const homeKeys = new Set(data.dishes.map((d) => dishKey(d.name)));
  const wishKeys = new Set(data.wishes.map((w) => dishKey(w.name)));
  const matchSpice = (spice: number) =>
    orderSpice === "全部" || (orderSpice === "不辣或微辣" ? spice >= 0 && spice <= 1 : spice >= 2);
  const matchQuick = (minutes: number) =>
    orderQuick === "全部" || (orderQuick === "30分钟内" ? minutes > 0 && minutes <= 30 : minutes > 30);
  const lastEatenAtOrder = new Map<string, string>();
  for (const o of data.orders) {
    if (o.status !== "开饭了") continue;
    for (const i of o.items) {
      const k = i.dishId != null ? `id-${i.dishId}` : `name-${i.dishName}`;
      if (!lastEatenAtOrder.has(k) || o.mealDate > lastEatenAtOrder.get(k)!) lastEatenAtOrder.set(k, o.mealDate);
    }
  }
  const eatenRecentlyOrder = (d: Dish) => {
    const last = lastEatenAtOrder.get(`id-${d.id}`) ?? lastEatenAtOrder.get(`name-${d.name}`);
    if (!last) return false;
    const days = Math.round((Date.parse(dateStr(new Date())) - Date.parse(last)) / 86400000);
    return days >= 0 && days <= 6;
  };
  const match = (name: string, category: string, ingredients: string, spice: number, minutes: number) =>
    (cat === "全部" || category === cat) &&
    matchSpice(spice) &&
    matchQuick(minutes) &&
    (query.trim() === "" || name.includes(query.trim()) || ingredients.includes(query.trim()));

  const home = data.dishes.filter(
    (d) =>
      (cat !== "收藏" || d.favorite) &&
      (orderRecent === "全部" || (orderRecent === "近7天吃过" ? eatenRecentlyOrder(d) : !eatenRecentlyOrder(d))) &&
      (orderOften === "全部" || (orderOften === "常点的" ? d.timesOrdered >= 2 : d.timesOrdered < 2)) &&
      (orderTried === "全部" || (orderTried === "点过的" ? d.timesOrdered > 0 : d.timesOrdered === 0)) &&
      (orderPhoto === "全部" || (orderPhoto === "有照片" ? d.image.trim() !== "" : d.image.trim() === "")) &&
      (orderSteps === "全部" || (orderSteps === "有做法" ? d.steps.trim() !== "" : d.steps.trim() === "")) &&
      (orderIngredients === "全部" || (orderIngredients === "有食材" ? d.ingredients.trim() !== "" : d.ingredients.trim() === "")) &&
      (orderFavorite === "全部" || (orderFavorite === "我收藏的" ? d.favorite : !d.favorite)) &&
      (orderMinutes === "全部" || (orderMinutes === "有用时" ? d.minutes > 0 : d.minutes <= 0)) &&
      (orderSpiceMarked === "全部" || (orderSpiceMarked === "标了辣度" ? d.spice >= 0 : d.spice < 0)) &&
      (orderComplete === "全部" ||
        (orderComplete === "信息齐了"
          ? d.steps.trim() !== "" && d.ingredients.trim() !== "" && d.minutes > 0 && d.spice >= 0
          : d.steps.trim() === "" || d.ingredients.trim() === "" || d.minutes <= 0 || d.spice < 0)) &&
      match(d.name, d.category, d.ingredients, d.spice, d.minutes),
  );
  const recommended = CATALOG.filter(
    (c) =>
      !homeKeys.has(dishKey(c.name)) &&
      cat !== "收藏" &&
      orderRecent !== "近7天吃过" &&
      orderOften !== "常点的" &&
      orderTried !== "点过的" &&
      orderPhoto !== "有照片" &&
      orderSteps !== "有做法" &&
      orderIngredients !== "有食材" &&
      orderFavorite !== "我收藏的" &&
      orderMinutes !== "有用时" &&
      orderSpiceMarked !== "标了辣度" &&
      orderComplete !== "信息齐了" &&
      match(c.name, c.category, c.ingredients, c.spice, c.minutes),
  );
  const q = query.trim();
  const hitQuery = (c: CatalogDish) =>
    q === "" ||
    c.name.includes(q) ||
    c.ingredients.includes(q) ||
    (c.aliases ?? []).some((a) => a.includes(q));
  const extraHits =
    cat === "收藏" || orderRecent === "近7天吃过" || orderOften === "常点的" || orderTried === "点过的" || orderPhoto === "有照片" || orderSteps === "有做法" || orderIngredients === "有食材" || orderFavorite === "我收藏的" || orderMinutes === "有用时" || orderSpiceMarked === "标了辣度" || orderComplete === "信息齐了" || (q === "" && cat === "全部")
      ? []
      : RECIPE_LIBRARY.filter(
          (c) =>
            !homeKeys.has(dishKey(c.name)) &&
            !CATALOG_NAMES.has(c.name) &&
            (cat === "全部" || c.category === cat) &&
            matchSpice(c.spice) &&
            matchQuick(c.minutes) &&
            hitQuery(c),
        );
  const discovered = [
    ...recommended.map((c) => ({ c, key: `cat-${c.name}` })),
    ...extraHits.map((c) => ({ c, key: `lib-${c.name}` })),
  ];
  const discoveryTitle = q
    ? "还没人会做？想吃的加心愿"
    : cat !== "全部" && cat !== "收藏"
      ? `更多${cat}`
      : "家常推荐";
  const recPaged =
    q === "" && cat === "全部" && orderSpice === "全部" && orderQuick === "全部" && orderRecent === "全部" && orderOften === "全部" && orderTried === "全部" && orderPhoto === "全部" && orderSteps === "全部" && orderIngredients === "全部" && orderFavorite === "全部" && orderMinutes === "全部" && orderSpiceMarked === "全部" && orderComplete === "全部" && discovered.length > 6;
  const recStart = recPaged ? (recBatch * 6) % discovered.length : 0;
  const shownDiscovered = recPaged
    ? [...discovered.slice(recStart), ...discovered.slice(0, recStart)].slice(0, 6)
    : discovered;
  const fullGroups = groupByOwner(data.dishes, members);
  const ownerOptions = ["all", ...fullGroups.map((g) => g.key)];
  const ownerLabels: Record<string, string> = {
    all: "所有人",
    ...Object.fromEntries(
      fullGroups.map((g) => [
        g.key,
        g.key === "rest" ? "还没分人" : g.title.replace(/的菜谱$/, ""),
      ]),
    ),
  };
  const ownerValue = ownerOptions.includes(ownerFilter) ? ownerFilter : "all";
  const groups = groupByOwner(home, members).filter((g) => ownerValue === "all" || g.key === ownerValue);
  const scopedDishes = groupByOwner(data.dishes, members)
    .filter((g) => ownerValue === "all" || g.key === ownerValue)
    .flatMap((g) => g.list);
  const advancedCount = [
    orderSpice,
    orderQuick,
    orderRecent,
    orderOften,
    orderTried,
    orderPhoto,
    orderSteps,
    orderIngredients,
    orderFavorite,
    orderMinutes,
    orderSpiceMarked,
    orderComplete,
  ].filter((v) => v !== "全部").length;
  const clearAdvancedFilters = () => {
    setOrderSpice("全部");
    setOrderQuick("全部");
    setOrderRecent("全部");
    setOrderOften("全部");
    setOrderTried("全部");
    setOrderPhoto("全部");
    setOrderSteps("全部");
    setOrderIngredients("全部");
    setOrderFavorite("全部");
    setOrderMinutes("全部");
    setOrderSpiceMarked("全部");
    setOrderComplete("全部");
  };
  const clearAllFilters = () => {
    setQuery("");
    setCat("全部");
    setOwnerFilter("all");
    clearAdvancedFilters();
  };
  const catLabel = (c: string) => c;
  const spiceBase = scopedDishes.filter(
    (d) => (cat !== "收藏" || d.favorite) && (cat === "全部" || cat === "收藏" || d.category === cat),
  );
  const mildCount = spiceBase.filter((d) => d.spice >= 0 && d.spice <= 1).length;
  const hotCount = spiceBase.filter((d) => d.spice >= 2).length;
  const quickBase = spiceBase.filter((d) => matchSpice(d.spice));
  const orderQuickCount = quickBase.filter((d) => d.minutes > 0 && d.minutes <= 30).length;
  const orderSlowCount = quickBase.filter((d) => d.minutes > 30).length;
  const recentBase = quickBase.filter((d) => matchQuick(d.minutes));
  const orderRecentCount = recentBase.filter(eatenRecentlyOrder).length;
  const orderNotRecentCount = recentBase.length - orderRecentCount;
  const oftenBase = recentBase.filter(
    (d) => orderRecent === "全部" || (orderRecent === "近7天吃过" ? eatenRecentlyOrder(d) : !eatenRecentlyOrder(d)),
  );
  const orderOftenCount = oftenBase.filter((d) => d.timesOrdered >= 2).length;
  const orderSeldomCount = oftenBase.length - orderOftenCount;
  const triedBase = oftenBase.filter(
    (d) => orderOften === "全部" || (orderOften === "常点的" ? d.timesOrdered >= 2 : d.timesOrdered < 2),
  );
  const orderTriedCount = triedBase.filter((d) => d.timesOrdered > 0).length;
  const orderUntriedCount = triedBase.length - orderTriedCount;
  const photoBase = triedBase.filter(
    (d) => orderTried === "全部" || (orderTried === "点过的" ? d.timesOrdered > 0 : d.timesOrdered === 0),
  );
  const orderPhotoCount = photoBase.filter((d) => d.image.trim() !== "").length;
  const orderNoPhotoCount = photoBase.length - orderPhotoCount;
  const stepsBase = photoBase.filter(
    (d) => orderPhoto === "全部" || (orderPhoto === "有照片" ? d.image.trim() !== "" : d.image.trim() === ""),
  );
  const orderStepsCount = stepsBase.filter((d) => d.steps.trim() !== "").length;
  const orderNoStepsCount = stepsBase.length - orderStepsCount;
  const ingredientsBase = stepsBase.filter(
    (d) => orderSteps === "全部" || (orderSteps === "有做法" ? d.steps.trim() !== "" : d.steps.trim() === ""),
  );
  const orderIngredientsCount = ingredientsBase.filter((d) => d.ingredients.trim() !== "").length;
  const orderNoIngredientsCount = ingredientsBase.length - orderIngredientsCount;
  const favoriteBase = ingredientsBase.filter(
    (d) => orderIngredients === "全部" || (orderIngredients === "有食材" ? d.ingredients.trim() !== "" : d.ingredients.trim() === ""),
  );
  const orderFavoriteCount = favoriteBase.filter((d) => d.favorite).length;
  const orderNotFavoriteCount = favoriteBase.length - orderFavoriteCount;
  const minutesBase = favoriteBase.filter(
    (d) => orderFavorite === "全部" || (orderFavorite === "我收藏的" ? d.favorite : !d.favorite),
  );
  const orderMinutesCount = minutesBase.filter((d) => d.minutes > 0).length;
  const orderNoMinutesCount = minutesBase.length - orderMinutesCount;
  const spiceMarkedBase = minutesBase.filter(
    (d) => orderMinutes === "全部" || (orderMinutes === "有用时" ? d.minutes > 0 : d.minutes <= 0),
  );
  const orderSpiceMarkedCount = spiceMarkedBase.filter((d) => d.spice >= 0).length;
  const orderNoSpiceMarkedCount = spiceMarkedBase.length - orderSpiceMarkedCount;
  const completeBase = spiceMarkedBase.filter(
    (d) => orderSpiceMarked === "全部" || (orderSpiceMarked === "标了辣度" ? d.spice >= 0 : d.spice < 0),
  );
  const orderCompleteCount = completeBase.filter(
    (d) => d.steps.trim() !== "" && d.ingredients.trim() !== "" && d.minutes > 0 && d.spice >= 0,
  ).length;
  const orderIncompleteCount = completeBase.length - orderCompleteCount;
  const todayPending = pending.filter((o) => o.mealDate === dateStr(new Date()));
  const shortResponse = (i: Order["items"][number]) => {
    const isMine = i.ownerId === me.id || (i.ownerId == null && i.owner !== "" && i.owner === me.name);
    if (i.cook) return i.cookId === me.id || (i.cookId == null && i.cook === me.name) ? "你来做" : `${i.cook}来做`;
    if (i.declined) return "等接手";
    if (i.owner) return isMine ? "等你回应" : `等${i.owner}回应`;
    return "等家人来做";
  };

  const lastEaten = new Map<string, string>();
  for (const o of data.orders) {
    if (o.status === "已取消") continue;
    for (const i of o.items) {
      const k = i.dishId != null ? `id-${i.dishId}` : `name-${i.dishName}`;
      if (!lastEaten.has(k) || o.mealDate > lastEaten.get(k)!) lastEaten.set(k, o.mealDate);
    }
  }
  const eatenLabel = (d: Dish) => {
    const last = lastEaten.get(`id-${d.id}`) ?? lastEaten.get(`name-${d.name}`);
    if (!last) return "";
    const days = Math.round((Date.parse(dateStr(new Date())) - Date.parse(last)) / 86400000);
    if (days < 0 || days > 6) return "";
    if (days === 0) return "今天点过";
    if (days === 1) return "昨天吃过";
    return `${days}天前吃过`;
  };
  const pickRandom = () => {
    const all: Omit<CartItem, "qty" | "note">[] = data.dishes.map((d) => ({
      key: `dish-${d.id}`,
      dishId: d.id,
      name: d.name,
      minutes: d.minutes,
    }));
    const taken = new Set([
      ...cart.map((c) => c.name),
      ...todayPending.flatMap((o) => o.items.map((i) => i.dishName)),
    ]);
    const fresh = all.filter((d) => !taken.has(d.name));
    const notRecent = fresh.filter((d) => {
      const dish = data.dishes.find((x) => x.id === d.dishId);
      const label = dish ? eatenLabel(dish) : "";
      return label === "" || label.endsWith("天前吃过") && parseInt(label) > 3;
    });
    const pool = notRecent.length > 0 ? notRecent : fresh.length > 0 ? fresh : all;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) {
      addToCart(pick);
      setNotice(
        notRecent.length > 0
          ? `随便来一道：${pick.name}，已加入点单（避开了今天已点和近3天吃过的）。`
          : fresh.length > 0
            ? `随便来一道：${pick.name}，已加入点单（避开了今天已点和点单里有的）。`
          : `随便来一道：${pick.name}，已加入点单（家里菜今天都点过了）。`,
      );
    } else {
      setNotice("家里菜谱还是空的，先让会做的人加几道菜。");
    }
  };

  const qtyOf = (key: string) => cart.find((c) => c.key === key)?.qty ?? 0;

  const submitWish = () => {
    const name = freeName.trim();
    if (!name) {
      setNotice("先写个菜名。");
      return;
    }
    const d = quickDish(name);
    if (homeKeys.has(dishKey(d.name))) {
      setNotice("这道菜家里已经有人会做，搜一下菜名就能点。");
      return;
    }
    if (wishKeys.has(dishKey(d.name))) {
      setNotice(`「${d.name}」已经在想吃清单里了。`);
      return;
    }
    addWish.mutate({ name: d.name, category: d.category, note: freeNote.trim() });
    setFreeName("");
    setFreeNote("");
  };

  return (
    <div>
      <motion.div
        style={reduce ? undefined : { scale: heroScale, y: heroY, opacity: heroOpacity }}
        className="mt-4"
      >
        <AuroraBackground className="rounded-[28px] bg-gradient-to-br from-[#8b5cf6] via-tomato to-[#4c1d95] shadow-[0_24px_44px_-18px_rgba(108,43,217,0.75)]">
          <ParallaxLayer className="absolute -right-3 -top-8 select-none text-[150px] font-extrabold leading-none text-white/10">
            饭
          </ParallaxLayer>
          <HeroBowl className="absolute -right-5 top-7 size-40" />
          <div className="relative px-5 py-5 text-white">
            <motion.p
              initial={reduce ? false : { y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 260, damping: 24 }}
              className="text-sm font-bold tracking-wide text-white/85"
            >
              今天 · {defaultMeal()} · 点家人的拿手菜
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
              挑几道想吃的，等家人回应。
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
                拿手菜 {data.dishes.length} 道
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
              {todayPending.map((o) => `${o.meal} ${o.items.map((i) => `${i.dishName}（${shortResponse(i)}）`).join("、")}（${o.status}）`).join("；")}
            </span>
            <span className="shrink-0 font-extrabold text-tomato">去看 →</span>
          </Btn>
        </Reveal>
      )}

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
        <div className="mt-2 flex items-center gap-2">
          {fullGroups.length > 1 && (
            <PillGroup
              label="按人看"
              layoutId="owner-filter-pill"
              options={ownerOptions}
              value={ownerValue}
              onChange={setOwnerFilter}
              labelOf={(v) => ownerLabels[v] ?? v}
              className="no-scrollbar min-w-0 flex-1 flex-nowrap overflow-x-auto"
            />
          )}
          <Btn
            variant={advancedCount > 0 ? "primary" : "outline"}
            ariaLabel={advancedCount > 0 ? `更多筛选，已选${advancedCount}项` : "更多筛选"}
            ariaExpanded={filterOpen}
            onClick={() => setFilterOpen(true)}
            className={`min-h-11 shrink-0 px-4 py-2.5 text-base ${fullGroups.length > 1 ? "" : "ml-auto"}`}
          >
            筛选{advancedCount > 0 ? `·已选${advancedCount}项` : ""}
          </Btn>
        </div>
      </div>

      {groups.map((g) => (
        <Fragment key={g.key}>
          <SectionHead title={g.title} sub={`${g.list.length} 道`} />
          <ul className="mt-4 grid grid-cols-2 items-stretch gap-3">
            {g.list.map((d, i) => {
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
                      g.key === "rest" && d.owner ? `${d.owner}的` : "",
                      eatenLabel(d),
                      d.timesOrdered > 0 ? `点过${d.timesOrdered}次` : "",
                      d.favorite ? "收藏" : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    qty={qtyOf(key)}
                    open={openKey === key}
                    onToggleOpen={() => setOpenKey(openKey === key ? null : key)}
                    onAdd={() => addToCart({ key, dishId: d.id, name: d.name, minutes: d.minutes })}
                    onQty={(q) => setQty(key, q)}
                  />
                </li>
              );
            })}
          </ul>
        </Fragment>
      ))}

      {groups.length === 0 &&
        (query.trim() !== "" ||
          cat !== "全部" ||
          ownerValue !== "all" ||
          orderSpice !== "全部" ||
          orderQuick !== "全部" ||
          orderRecent !== "全部" ||
          orderOften !== "全部" ||
          orderTried !== "全部" ||
          orderPhoto !== "全部" ||
          orderSteps !== "全部" ||
          orderIngredients !== "全部" ||
          orderFavorite !== "全部" ||
          orderMinutes !== "全部" ||
          orderSpiceMarked !== "全部" ||
          orderComplete !== "全部") && (
        <div className="mt-8 text-center">
          <p className="text-lg font-medium text-dim">按现在的筛选，家里还没有能点的拿手菜。</p>
          <Btn
            variant="soft"
            ariaLabel="清空点菜筛选，看全部拿手菜"
            onClick={clearAllFilters}
            className="mt-3 min-h-11 px-5 py-2.5 text-sm"
          >
            {data.dishes.length > 0 ? `清空筛选，看全部${data.dishes.length}道` : "清空筛选"}
          </Btn>
          {discovered.length === 0 && (
            <p className="mt-3 text-sm font-medium text-dim">也可以在下面写进想吃清单，等家人认领。</p>
          )}
        </div>
      )}

      {discovered.length > 0 && (
        <>
          <SectionHead title={discoveryTitle} sub="想吃就加心愿，等家人认领" />
          <ul className="mt-4 space-y-2.5">
            {shownDiscovered.map(({ c, key }) => {
              const wished = wishKeys.has(dishKey(c.name));
              const img = dishImage(undefined, c.name);
              return (
                <li key={key}>
                  <div className="flex items-center gap-3 rounded-[20px] bg-card p-3 shadow-sm ring-1 ring-line">
                    {img ? (
                      <img
                        src={img}
                        alt={`${c.name}成品图`}
                        loading="lazy"
                        decoding="async"
                        className="size-12 shrink-0 rounded-2xl object-cover ring-1 ring-line"
                      />
                    ) : (
                      <span
                        aria-hidden
                        className="flex size-12 shrink-0 items-center justify-center rounded-2xl text-2xl"
                        style={{ backgroundColor: CAT_STYLE[c.category].bg }}
                      >
                        {dishIcon(c.name, c.category)}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-extrabold">{c.name}</span>
                      <span className="block truncate text-sm font-medium text-dim">
                        {c.category} · 约{c.minutes}分钟
                      </span>
                    </span>
                    <Btn
                      variant={wished ? "soft" : "outline"}
                      ariaLabel={wished ? `${c.name}已在想吃清单` : `想吃${c.name}`}
                      disabled={wished || addWish.isPending}
                      onClick={() => addWish.mutate({ name: c.name, category: c.category })}
                      className="min-h-11 shrink-0 px-4 py-2 text-sm"
                    >
                      {wished ? "已许愿" : "＋ 想吃"}
                    </Btn>
                  </div>
                </li>
              );
            })}
          </ul>
          {recPaged && (
            <Btn
              variant="soft"
              ariaLabel="家常推荐换一批"
              onClick={() => setRecBatch((b) => b + 1)}
              className="mt-3 min-h-11 w-full px-4 py-2.5 text-sm"
            >
              换一批（共{discovered.length}道还没人会做）
            </Btn>
          )}
        </>
      )}

      {home.length === 0 && discovered.length === 0 && query.trim() === "" && cat === "全部" && ownerValue === "all" && (
        <p className="py-12 text-center text-lg font-medium text-dim">没找到这道菜，可以在下面写进想吃清单。</p>
      )}

      <Reveal className="mt-8">
        <div className="rounded-[24px] bg-card p-5 shadow-sm ring-1 ring-line">
          <h2 className="text-xl font-extrabold tracking-tight">想吃清单</h2>
          <p className="mt-1 text-sm font-medium leading-relaxed text-dim">
            家里还没人会做的菜写在这里；会做的家人点「我会做」，就进他的拿手菜。
          </p>
          {data.wishes.length > 0 && (
            <p className="mt-2 text-sm font-bold leading-relaxed">
              {(() => {
                const byWho = new Map<string, number>();
                let oldest = 0;
                for (const w of data.wishes) {
                  const who = w.createdBy || "家人";
                  byWho.set(who, (byWho.get(who) ?? 0) + 1);
                  const days = Math.floor((Date.now() - new Date(w.createdAt).getTime()) / 86400000);
                  if (Number.isFinite(days) && days > oldest) oldest = days;
                }
                const whoText = [...byWho.entries()].map(([who, n]) => `${who === me.name ? "你" : who}想吃${n}道`).join("、");
                return `${data.wishes.length}道等认领 · ${whoText}${oldest >= 1 ? ` · 最久等了${oldest}天` : ""}`;
              })()}
            </p>
          )}
          <div className="mt-3 flex gap-2">
            <input
              aria-label="想吃的菜名"
              placeholder="写个菜名，如：酸菜鱼"
              value={freeName}
              onChange={(e) => setFreeName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  submitWish();
                }
              }}
              className={`${inputCls} min-w-0 flex-1`}
            />
            <Btn className="shrink-0 px-5 py-3" disabled={addWish.isPending} onClick={submitWish}>
              加进清单
            </Btn>
          </div>
          <input
            aria-label="想吃备注"
            placeholder="备注可不写，如：少辣、周末吃"
            value={freeNote}
            maxLength={60}
            onChange={(e) => setFreeNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submitWish();
              }
            }}
            className={`${inputCls} mt-2 w-full`}
          />
          {data.wishes.length > 3 && (
            <input
              aria-label="搜想吃清单"
              placeholder="搜菜名、备注或谁想吃"
              value={wishQuery}
              onChange={(e) => setWishQuery(e.target.value)}
              className={`${inputCls} mt-3 w-full`}
            />
          )}
          {[...new Set(data.wishes.map((w) => w.createdBy).filter(Boolean))].length > 1 && (
            <div className="mt-3">
              <PillGroup
                label="看谁想吃的"
                layoutId="wish-who-pill"
                options={["全部", ...[...new Set(data.wishes.map((w) => w.createdBy).filter(Boolean))]]}
                value={wishWho}
                labelOf={(opt) => (opt === me.name ? "你" : opt)}
                onChange={setWishWho}
              />
            </div>
          )}
          {[...new Set(data.wishes.map((w) => w.category).filter(Boolean))].length > 1 && (
            <div className="mt-3">
              <PillGroup
                label="看哪类想吃的"
                layoutId="wish-cat-pill"
                options={["全部", ...[...new Set(data.wishes.map((w) => w.category).filter(Boolean))]]}
                value={wishCat}
                onChange={setWishCat}
              />
            </div>
          )}
          {data.wishes.some((w) => data.dishes.some((d) => dishKey(d.name) === dishKey(w.name))) &&
            data.wishes.some((w) => !data.dishes.some((d) => dishKey(d.name) === dishKey(w.name))) && (
            <div className="mt-3">
              <PillGroup
                label="看想吃的有没有人会做"
                layoutId="wish-ready-pill"
                options={["全部", "已有人会做", "还没人会做"]}
                value={wishReady}
                onChange={setWishReady}
              />
            </div>
          )}
          {data.wishes.some((w) => Math.floor((Date.now() - new Date(w.createdAt).getTime()) / 86400000) >= 1) &&
            data.wishes.some((w) => Math.floor((Date.now() - new Date(w.createdAt).getTime()) / 86400000) < 1) && (
            <div className="mt-3">
              <PillGroup
                label="看想吃的等了多久"
                layoutId="wish-wait-pill"
                options={["全部", "等了1天以上", "今天刚想吃"]}
                value={wishWait}
                onChange={setWishWait}
              />
            </div>
          )}
          {data.wishes.some((w) => (w.note ?? "").trim() !== "") &&
            data.wishes.some((w) => (w.note ?? "").trim() === "") && (
            <div className="mt-3">
              <PillGroup
                label="看想吃的有没备注"
                layoutId="wish-note-pill"
                options={["全部", "有备注", "没备注"]}
                value={wishNote}
                onChange={setWishNote}
              />
            </div>
          )}
          {data.wishes.length > 0 ? (
            <>
            <ul aria-label="想吃清单" className="mt-4 space-y-2">
              {data.wishes
                .filter((w) => wishWho === "全部" || w.createdBy === wishWho)
                .filter((w) => wishCat === "全部" || w.category === wishCat)
                .filter(
                  (w) =>
                    wishReady === "全部" ||
                    data.dishes.some((d) => dishKey(d.name) === dishKey(w.name)) ===
                      (wishReady === "已有人会做"),
                )
                .filter(
                  (w) =>
                    wishWait === "全部" ||
                    Math.floor((Date.now() - new Date(w.createdAt).getTime()) / 86400000) >= 1 ===
                      (wishWait === "等了1天以上"),
                )
                .filter(
                  (w) =>
                    wishNote === "全部" ||
                    ((w.note ?? "").trim() !== "") === (wishNote === "有备注"),
                )
                .filter((w) => {
                  const q = wishQuery.trim();
                  return !q || [w.name, w.category, w.createdBy, w.note].some((s) => s?.includes(q));
                })
                .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
                .map((w) => {
                  const days = Math.floor((Date.now() - new Date(w.createdAt).getTime()) / 86400000);
                  const waited = Number.isFinite(days) && days >= 1 ? ` · 等了${days}天` : "";
                  const known = data.dishes.find((d) => dishKey(d.name) === dishKey(w.name));
                  const inCart = known ? qtyOf(`dish-${known.id}`) : 0;
                  return (
                <li key={w.id} className="flex items-center gap-2 rounded-2xl bg-soft px-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-bold">{w.name}</span>
                    <span className="block truncate text-xs font-medium text-dim">
                      {w.category}
                      {w.createdBy ? ` · ${w.createdBy}想吃` : ""}
                      {known ? ` · ${known.owner ? `${known.owner === me.name ? "你" : known.owner}会做` : "家里已有，还没分人"}` : ""}
                      {w.note ? ` · ${w.note}` : ""}
                      {waited}
                    </span>
                  </span>
                  {known ? (
                    <Btn
                      variant="outline"
                      ariaLabel={`点这道${w.name}`}
                      onClick={() => {
                        addToCart({ key: `dish-${known.id}`, dishId: known.id, name: known.name, minutes: known.minutes });
                        setNotice(`已加入点单：${known.name}${known.owner ? `，等${known.owner}回应` : "，等家人接手"}。`);
                      }}
                      className="min-h-11 shrink-0 px-3.5 py-2 text-sm"
                    >
                      {inCart > 0 ? `已有${inCart}份，再加` : "点这道"}
                    </Btn>
                  ) : (
                    <Btn
                      variant="outline"
                      ariaLabel={`我会做${w.name}，收进我的拿手菜`}
                      disabled={claimWish.isPending}
                      onClick={() => claimWish.mutate(w)}
                      className="min-h-11 shrink-0 px-3.5 py-2 text-sm"
                    >
                      我会做
                    </Btn>
                  )}
                  <button
                    type="button"
                    aria-label={`删掉愿望${w.name}`}
                    onClick={() => delWish.mutate(w)}
                    className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-lg font-bold text-dim"
                  >
                    ×
                  </button>
                </li>
                  );
                })}
            </ul>
            {(wishQuery.trim() || wishWho !== "全部" || wishCat !== "全部" || wishReady !== "全部" || wishWait !== "全部" || wishNote !== "全部") &&
              data.wishes
                .filter((w) => wishWho === "全部" || w.createdBy === wishWho)
                .filter((w) => wishCat === "全部" || w.category === wishCat)
                .filter(
                  (w) =>
                    wishReady === "全部" ||
                    data.dishes.some((d) => dishKey(d.name) === dishKey(w.name)) ===
                      (wishReady === "已有人会做"),
                )
                .filter(
                  (w) =>
                    wishWait === "全部" ||
                    Math.floor((Date.now() - new Date(w.createdAt).getTime()) / 86400000) >= 1 ===
                      (wishWait === "等了1天以上"),
                )
                .filter(
                  (w) =>
                    wishNote === "全部" ||
                    ((w.note ?? "").trim() !== "") === (wishNote === "有备注"),
                )
                .filter((w) => {
                  const q = wishQuery.trim();
                  return !q || [w.name, w.category, w.createdBy, w.note].some((s) => s?.includes(q));
                }).length === 0 && (
                <p className="mt-3 text-sm font-medium text-dim">
                  {wishQuery.trim() ? `没找到和「${wishQuery.trim()}」有关的想吃菜。` : "这样筛暂时没有想吃的菜。"}
                  <button
                    type="button"
                    onClick={() => {
                      setWishQuery("");
                      setWishWho("全部");
                      setWishCat("全部");
                      setWishReady("全部");
                      setWishWait("全部");
                      setWishNote("全部");
                    }}
                    className="ml-2 min-h-11 cursor-pointer font-bold text-ink underline"
                  >
                    看全部{data.wishes.length}道
                  </button>
                </p>
              )}
            </>
          ) : (
            <p className="mt-4 text-sm font-medium text-dim">还没有想吃的，先许个愿吧。</p>
          )}
          {(data.wishHistory?.length ?? 0) > 0 && (
            <div className="mt-5">
              <h3 className="text-sm font-extrabold text-dim">最近认领</h3>
              <ul aria-label="最近认领" className="mt-2 space-y-1.5">
                {data.wishHistory!.slice(0, 5).map((w) => {
                  const dish =
                    data.dishes.find((d) => d.name === w.name && d.owner === w.claimedBy) ??
                    data.dishes.find((d) => d.name === w.name);
                  const inCart = dish ? qtyOf(`dish-${dish.id}`) : 0;
                  return (
                    <li key={w.id} className="flex items-center gap-2 text-sm font-medium text-dim">
                      <span className="min-w-0 flex-1 truncate">
                        {w.name}
                        {w.createdBy ? ` · ${w.createdBy}想吃` : ""}
                        {w.claimedBy ? `，${w.claimedBy}会做` : ""}
                      </span>
                      {dish && (
                        <Btn
                          variant="outline"
                          ariaLabel={`点这道${w.name}`}
                          onClick={() => {
                            addToCart({ key: `dish-${dish.id}`, dishId: dish.id, name: dish.name, minutes: dish.minutes });
                            setNotice(`已加入点单：${dish.name}${dish.owner ? `，等${dish.owner}回应` : ""}。`);
                          }}
                          className="min-h-11 shrink-0 px-3.5 py-2 text-sm"
                        >
                          {inCart > 0 ? `点单里已有${inCart}份，再加` : "点这道"}
                        </Btn>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </Reveal>

      <Sheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        title="筛选拿手菜"
        footer={
          <div className="flex items-center gap-3">
            <Btn
              variant="soft"
              disabled={advancedCount === 0}
              onClick={clearAdvancedFilters}
              className="min-h-12 flex-1 px-4 py-3 text-base"
            >
              清空筛选
            </Btn>
            <Btn onClick={() => setFilterOpen(false)} className="min-h-12 flex-[2] px-4 py-3 text-base">
              看 {home.length} 道菜
            </Btn>
          </div>
        }
      >
        <div className="space-y-4 pb-2">
          {mildCount > 0 && hotCount > 0 && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">辣不辣</p>
              <PillGroup
                label="点菜按辣不辣看"
                layoutId="order-spice-pill"
                options={["全部", "不辣或微辣", "中辣以上"]}
                value={orderSpice}
                onChange={(v) => setOrderSpice(v as "全部" | "不辣或微辣" | "中辣以上")}
              />
            </div>
          )}
          {((orderQuickCount > 0 && orderSlowCount > 0) || orderQuick !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">做起来快不快</p>
              <PillGroup
                label="点菜按做起来快不快看"
                layoutId="order-quick-pill"
                options={["全部", "30分钟内", "超过30分钟"]}
                value={orderQuick}
                onChange={(v) => setOrderQuick(v as "全部" | "30分钟内" | "超过30分钟")}
              />
            </div>
          )}
          {((orderRecentCount > 0 && orderNotRecentCount > 0) || orderRecent !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">近 7 天吃没吃过</p>
              <PillGroup
                label="点菜按近7天吃没吃过看"
                layoutId="order-recent-pill"
                options={["全部", "近7天吃过", "7天没吃过"]}
                value={orderRecent}
                onChange={(v) => setOrderRecent(v as "全部" | "近7天吃过" | "7天没吃过")}
              />
            </div>
          )}
          {((orderOftenCount > 0 && orderSeldomCount > 0) || orderOften !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">点得常不常</p>
              <PillGroup
                label="点菜按点得常不常看"
                layoutId="order-often-pill"
                options={["全部", "常点的", "不常点的"]}
                value={orderOften}
                onChange={(v) => setOrderOften(v as "全部" | "常点的" | "不常点的")}
              />
            </div>
          )}
          {((orderTriedCount > 0 && orderUntriedCount > 0) || orderTried !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">有没有被点过</p>
              <PillGroup
                label="点菜按有没有被点过看"
                layoutId="order-tried-pill"
                options={["全部", "点过的", "还没被点过"]}
                value={orderTried}
                onChange={(v) => setOrderTried(v as "全部" | "点过的" | "还没被点过")}
              />
            </div>
          )}
          {((orderPhotoCount > 0 && orderNoPhotoCount > 0) || orderPhoto !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">有没有自家照片</p>
              <PillGroup
                label="点菜按有没有自家照片看"
                layoutId="order-photo-pill"
                options={["全部", "有照片", "没照片"]}
                value={orderPhoto}
                onChange={(v) => setOrderPhoto(v as "全部" | "有照片" | "没照片")}
              />
            </div>
          )}
          {((orderStepsCount > 0 && orderNoStepsCount > 0) || orderSteps !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">有没有做法</p>
              <PillGroup
                label="点菜按有没有做法看"
                layoutId="order-steps-pill"
                options={["全部", "有做法", "没写做法"]}
                value={orderSteps}
                onChange={(v) => setOrderSteps(v as "全部" | "有做法" | "没写做法")}
              />
            </div>
          )}
          {((orderIngredientsCount > 0 && orderNoIngredientsCount > 0) || orderIngredients !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">有没有食材</p>
              <PillGroup
                label="点菜按有没有食材看"
                layoutId="order-ingredients-pill"
                options={["全部", "有食材", "没写食材"]}
                value={orderIngredients}
                onChange={(v) => setOrderIngredients(v as "全部" | "有食材" | "没写食材")}
              />
            </div>
          )}
          {((orderFavoriteCount > 0 && orderNotFavoriteCount > 0) || orderFavorite !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">我有没有收藏</p>
              <PillGroup
                label="点菜按我有没有收藏看"
                layoutId="order-favorite-pill"
                options={["全部", "我收藏的", "没收藏"]}
                value={orderFavorite}
                onChange={(v) => setOrderFavorite(v as "全部" | "我收藏的" | "没收藏")}
              />
            </div>
          )}
          {((orderMinutesCount > 0 && orderNoMinutesCount > 0) || orderMinutes !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">有没有写用时</p>
              <PillGroup
                label="点菜按有没有写用时看"
                layoutId="order-minutes-pill"
                options={["全部", "有用时", "没写用时"]}
                value={orderMinutes}
                onChange={(v) => setOrderMinutes(v as "全部" | "有用时" | "没写用时")}
              />
            </div>
          )}
          {((orderSpiceMarkedCount > 0 && orderNoSpiceMarkedCount > 0) || orderSpiceMarked !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">有没有标辣度</p>
              <PillGroup
                label="点菜按有没有标辣度看"
                layoutId="order-spice-marked-pill"
                options={["全部", "标了辣度", "没标辣度"]}
                value={orderSpiceMarked}
                onChange={(v) => setOrderSpiceMarked(v as "全部" | "标了辣度" | "没标辣度")}
              />
            </div>
          )}
          {((orderCompleteCount > 0 && orderIncompleteCount > 0) || orderComplete !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">信息齐不齐</p>
              <PillGroup
                label="点菜按信息齐不齐看"
                layoutId="order-complete-pill"
                options={["全部", "信息齐了", "还缺信息"]}
                value={orderComplete}
                onChange={(v) => setOrderComplete(v as "全部" | "信息齐了" | "还缺信息")}
              />
            </div>
          )}
        </div>
      </Sheet>
    </div>
  );
}


function PendingTab({
  orders,
  me,
  goOrder,
  setNotice,
}: {
  orders: Order[];
  me: SessionUser;
  goOrder: () => void;
  setNotice: (s: string) => void;
}) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const fail = (e?: unknown) => setNotice(e instanceof Error ? e.message : "没存上，再试一次。");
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
  const claim = useMutation({
    mutationFn: (itemId: number) => api.claimItem({ itemId }),
    onSuccess: () => setNotice("接单了，这道菜你来做。"),
    onError: fail,
    onSettled: invalidate,
  });
  const decline = useMutation({
    mutationFn: (itemId: number) => api.declineItem({ itemId }),
    onSuccess: () => setNotice("知道了，这顿做不了，家人可以接手。"),
    onError: fail,
    onSettled: invalidate,
  });
  const [openItem, setOpenItem] = useState<number | null>(null);
  const [openShop, setOpenShop] = useState<number | null>(null);
  const [openMergedShop, setOpenMergedShop] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState<number | null>(null);
  const [relatedOnly, setRelatedOnly] = useState(false);
  const [pendingQuery, setPendingQuery] = useState("");
  const [pendingStatus, setPendingStatus] = useState("全部状态");
  const [pendingWho, setPendingWho] = useState("全部");
  const [pendingCook, setPendingCook] = useState("全部");
  const [pendingNote, setPendingNote] = useState("全部");
  const [pendingWhen, setPendingWhen] = useState("全部");
  const [pendingSize, setPendingSize] = useState("全部");
  const [pendingHands, setPendingHands] = useState("全部");
  const [pendingMeal, setPendingMeal] = useState("全部");
  const [pendingShop, setPendingShop] = useState("全部");
  const [pendingReply, setPendingReply] = useState("全部");
  const [pendingProgress, setPendingProgress] = useState("全部");
  const [pendingDeclined, setPendingDeclined] = useState("全部");
  const [pendingFilterOpen, setPendingFilterOpen] = useState(false);
  const pendingAdvancedCount = [
    pendingWho,
    pendingCook,
    pendingNote,
    pendingWhen,
    pendingSize,
    pendingHands,
    pendingMeal,
    pendingShop,
    pendingReply,
    pendingProgress,
    pendingDeclined,
  ].filter((v) => v !== "全部").length;
  const clearPendingAdvanced = () => {
    setPendingWho("全部");
    setPendingCook("全部");
    setPendingNote("全部");
    setPendingWhen("全部");
    setPendingSize("全部");
    setPendingHands("全部");
    setPendingMeal("全部");
    setPendingShop("全部");
    setPendingReply("全部");
    setPendingProgress("全部");
    setPendingDeclined("全部");
  };

  const isOwner = (it: Order["items"][number]) =>
    it.ownerId === me.id || (it.ownerId == null && it.owner !== "" && it.owner === me.name);
  const isCook = (it: Order["items"][number]) =>
    it.cookId === me.id || (it.cookId == null && it.cook !== "" && it.cook === me.name);
  const related = (it: Order["items"][number]) => isOwner(it) || isCook(it);
  const responseText = (it: Order["items"][number]) => {
    const ownerTag = it.owner ? `${it.owner}的拿手菜` : "";
    const prefix = ownerTag ? `${ownerTag} · ` : "";
    if (it.cook) {
      const who = isCook(it) ? "你来做" : `${it.cook}来做`;
      const handover = it.owner && it.owner !== it.cook ? `，接手${it.owner}的菜` : "";
      return `${prefix}${who}${handover}`;
    }
    if (it.declined) {
      return `${prefix}${isOwner(it) ? "你说这顿做不了" : `${it.owner || "做的人"}这顿做不了`}，等家人接手`;
    }
    if (it.owner) return `${prefix}${isOwner(it) ? "等你回应" : `等${it.owner}回应，也可直接接手`}`;
    return "等家人来做";
  };
  const relatedOrders = orders.filter((o) => o.items.some(related));
  const scopedOrders = relatedOnly ? relatedOrders : orders;
  const pendingCookNames = [...new Set(scopedOrders.flatMap((o) => o.items.map((i) => i.cook || (!i.declined ? i.owner : ""))).filter(Boolean))];
  const hasHandover = scopedOrders.some((o) => o.items.some((i) => !i.cook && (i.declined || !i.owner)));
  const handsOf = (o: Order) => new Set(o.items.map((i) => i.cook || (!i.declined ? i.owner : "")).filter(Boolean)).size;
  const shopStateOf = (o: Order) => {
    const ings = new Set(o.items.flatMap((i) => splitIngredients(i.ingredients)));
    if (ings.size === 0) return "";
    return [...ings].every((ing) => o.checkedIngredients.includes(ing)) ? "食材买齐了" : "还没买齐";
  };
  const replyStateOf = (o: Order) => (o.items.every((i) => i.cook) ? "都安排好了" : "还有菜没人做");
  const progressStateOf = (o: Order) => (o.items.some((i) => i.done) ? "有菜做完了" : "还没开做");
  const declinedStateOf = (o: Order) => (o.items.some((i) => i.declined && !i.cook) ? "有人做不了" : "没人说做不了");
  const visibleOrders = scopedOrders.filter((o) => {
    if (pendingStatus !== "全部状态" && o.status !== pendingStatus) return false;
    if (pendingWho !== "全部" && o.orderedBy !== pendingWho) return false;
    if (pendingCook === "等接手" && !o.items.some((i) => !i.cook && (i.declined || !i.owner))) return false;
    if (pendingCook !== "全部" && pendingCook !== "等接手" && !o.items.some((i) => (i.cook || (!i.declined ? i.owner : "")) === pendingCook)) return false;
    if (pendingWhen !== "全部" && (o.mealDate <= dateStr(new Date())) !== (pendingWhen === "今天及以前")) return false;
    if (pendingSize !== "全部" && (o.items.length <= 1) !== (pendingSize === "就一道")) return false;
    if (pendingHands !== "全部" && (handsOf(o) <= 1) !== (pendingHands === "一个人做")) return false;
    if (pendingMeal !== "全部" && o.meal !== pendingMeal) return false;
    if (pendingShop !== "全部" && shopStateOf(o) !== pendingShop) return false;
    if (pendingReply !== "全部" && replyStateOf(o) !== pendingReply) return false;
    if (pendingProgress !== "全部" && progressStateOf(o) !== pendingProgress) return false;
    if (pendingDeclined !== "全部" && declinedStateOf(o) !== pendingDeclined) return false;
    if (pendingNote !== "全部" && ((o.note ?? "").trim() !== "" || o.items.some((i) => (i.note ?? "").trim() !== "")) !== (pendingNote === "有备注")) return false;
    const q = pendingQuery.trim();
    return !q || [o.orderedBy, o.meal, o.note, ...o.items.flatMap((i) => [i.dishName, i.cook, i.owner])].some((x) => x?.includes(q));
  });
  const pendingCooks = new Map<string, number>();
  for (const o of visibleOrders) {
    for (const it of o.items) {
      if (it.done) continue;
      const who = it.cook ? (isCook(it) ? "你" : it.cook) : !it.declined && it.owner ? (isOwner(it) ? "你" : it.owner) : "等接手";
      pendingCooks.set(who, (pendingCooks.get(who) ?? 0) + 1);
    }
  }
  const mergedShop = new Map<string, { count: number; orderIds: number[]; checkedOrders: number }>();
  for (const o of orders) {
    const inOrder = new Set<string>();
    for (const it of o.items) {
      for (const ing of splitIngredients(it.ingredients)) {
        const entry = mergedShop.get(ing) ?? { count: 0, orderIds: [], checkedOrders: 0 };
        entry.count += 1;
        if (!inOrder.has(ing)) {
          entry.orderIds.push(o.id);
          if (o.checkedIngredients.includes(ing)) entry.checkedOrders += 1;
          inOrder.add(ing);
        }
        mergedShop.set(ing, entry);
      }
    }
  }
  const mergedBought = [...mergedShop.values()].filter((e) => e.checkedOrders === e.orderIds.length).length;
  const copyShop = async (title: string, lines: string[]) => {
    if (lines.length === 0) return;
    const text = [title, ...lines.map((line) => `- ${line}`)].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setNotice(`还没买的${lines.length}样复制好了，发给家人照着买。`);
    } catch {
      setNotice(text);
    }
  };
  const toggleMerged = useMutation({
    mutationFn: (args: { ingredient: string; orderIds: number[]; checked: boolean }) =>
      Promise.all(args.orderIds.map((orderId) => api.toggleIngredient({ orderId, ingredient: args.ingredient, checked: args.checked }))),
    onError: fail,
    onSettled: invalidate,
  });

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
        <p className="mt-2 text-base text-dim">点好的单都在这儿，每道菜点「我来做」就算接单。</p>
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
        <span className="text-sm font-medium text-dim">
          {visibleOrders.length} 单
        </span>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
          <PillGroup
            label="看待做的范围"
            layoutId="pending-scope-pill"
            options={["全部", "和我相关"]}
            value={relatedOnly ? "和我相关" : "全部"}
            onChange={(v) => setRelatedOnly(v === "和我相关")}
            className="flex-nowrap"
          />
          {orders.length > 1 && (
            <PillGroup
              label="看待做的状态"
              layoutId="pending-status-pill"
              options={["全部状态", "待做", "做着呢"]}
              value={pendingStatus}
              onChange={setPendingStatus}
              className="flex-nowrap"
            />
          )}
        </div>
        <Btn
          variant={pendingAdvancedCount > 0 ? "primary" : "outline"}
          ariaLabel={pendingAdvancedCount > 0 ? `更多筛选，已选${pendingAdvancedCount}项` : "更多筛选"}
          ariaExpanded={pendingFilterOpen}
          onClick={() => setPendingFilterOpen(true)}
          className="min-h-11 shrink-0 px-4 py-2.5 text-base"
        >
          筛选{pendingAdvancedCount > 0 ? `·已选${pendingAdvancedCount}项` : ""}
        </Btn>
      </div>
      {orders.length > 3 && (
        <input
          aria-label="搜待做的单"
          placeholder="搜菜名、谁点的或谁做的"
          value={pendingQuery}
          onChange={(e) => setPendingQuery(e.target.value)}
          className={`${inputCls} mt-3 w-full`}
        />
      )}
      {pendingCooks.size > 0 && (
        <p aria-label="还没做完谁做几道" className="mt-3 rounded-[20px] bg-soft px-4 py-3 text-base font-semibold leading-relaxed">
          还没做完：{[...pendingCooks.entries()].map(([who, count]) => `${who}做 ${count} 道`).join(" · ")}
        </p>
      )}

      {orders.length > 1 && mergedShop.size > 0 && (
        <section aria-label="合并买菜清单" className="mt-4 rounded-[24px] bg-card p-4 shadow-sm ring-1 ring-line">
          <Btn
            variant="ghost"
            ariaExpanded={openMergedShop}
            onClick={() => setOpenMergedShop(!openMergedShop)}
            className="min-h-11 px-2 py-2 text-base text-tomato"
          >
            合并买菜清单（{orders.length}单 · {mergedShop.size}样{mergedBought > 0 ? ` · 已买${mergedBought}` : ""}）
            {openMergedShop ? "收起" : "展开"}
          </Btn>
          <Expand open={openMergedShop}>
            {mergedShop.size > mergedBought && (
              <Btn
                variant="outline"
                className="mb-2 min-h-11 px-4 py-2 text-sm"
                onClick={() =>
                  void copyShop(
                    "买菜清单（还没买）",
                    [...mergedShop.entries()]
                      .filter(([, entry]) => entry.checkedOrders !== entry.orderIds.length)
                      .map(([ing, entry]) => (entry.count > 1 ? `${ing} ×${entry.count}` : ing)),
                  )
                }
              >
                复制还没买的
              </Btn>
            )}
            <ul className="flex flex-wrap gap-2 pb-2 pt-1">
              {[...mergedShop.entries()].map(([ing, entry]) => {
                const checked = entry.checkedOrders === entry.orderIds.length;
                return (
                  <li key={ing}>
                    <motion.button
                      type="button"
                      aria-pressed={checked}
                      aria-label={`合并食材${ing}${checked ? "已买" : "没买"}`}
                      disabled={toggleMerged.isPending}
                      onClick={() => toggleMerged.mutate({ ingredient: ing, orderIds: entry.orderIds, checked: !checked })}
                      whileTap={{ scale: 0.92 }}
                      transition={springTap}
                      className={`flex min-h-11 cursor-pointer items-center rounded-full px-4 py-2.5 text-base font-semibold transition-colors ${
                        checked ? "bg-soft text-dim line-through" : "bg-card text-ink ring-1 ring-line"
                      }`}
                    >
                      {checked ? "✓ " : ""}
                      {ing}
                      {entry.count > 1 ? ` ×${entry.count}` : ""}
                    </motion.button>
                  </li>
                );
              })}
            </ul>
          </Expand>
        </section>
      )}

      {visibleOrders.length === 0 ? (
        <div className="mt-6 rounded-[24px] bg-card p-5 text-center shadow-sm ring-1 ring-line">
          <p className="text-base font-medium leading-relaxed text-dim">
            {pendingQuery.trim()
              ? `没找到和「${pendingQuery.trim()}」有关的待做单。`
              : pendingDeclined !== "全部"
                ? `没有${pendingDeclined}的${pendingStatus === "全部状态" ? "" : `「${pendingStatus}」`}待做单。`
              : pendingProgress !== "全部"
                ? `没有${pendingProgress}的${pendingStatus === "全部状态" ? "" : `「${pendingStatus}」`}待做单。`
              : pendingReply !== "全部"
                ? `没有${pendingReply}的${pendingStatus === "全部状态" ? "" : `「${pendingStatus}」`}待做单。`
              : pendingShop !== "全部"
                ? `没有${pendingShop}的${pendingStatus === "全部状态" ? "" : `「${pendingStatus}」`}待做单。`
              : pendingMeal !== "全部"
                ? `没有${pendingMeal}的${pendingStatus === "全部状态" ? "" : `「${pendingStatus}」`}待做单。`
              : pendingCook === "等接手"
                ? `没有等接手的${pendingStatus === "全部状态" ? "" : `「${pendingStatus}」`}待做单，都有人做了。`
                : pendingCook !== "全部"
                  ? `没有${pendingCook === me.name ? "你" : pendingCook}做的${pendingStatus === "全部状态" ? "" : `「${pendingStatus}」`}待做单。`
                : pendingSize !== "全部"
                  ? `没有${pendingSize}的${pendingStatus === "全部状态" ? "" : `「${pendingStatus}」`}待做单。`
                : pendingWhen !== "全部"
                  ? `没有${pendingWhen}的${pendingStatus === "全部状态" ? "" : `「${pendingStatus}」`}待做单。`
                : pendingNote !== "全部"
                  ? `没有${pendingNote}的${pendingStatus === "全部状态" ? "" : `「${pendingStatus}」`}待做单。`
                : pendingWho !== "全部"
                  ? `没有${pendingWho === me.name ? "你" : pendingWho}点的${pendingStatus === "全部状态" ? "" : `「${pendingStatus}」`}待做单。`
                  : pendingStatus !== "全部状态"
                    ? `还没有「${pendingStatus}」的单。`
                    : "还没有和你相关的待做菜。家人点了你的拿手菜，或者你点了「我来做」，会出现在这里。"}
          </p>
          <Btn
            variant="soft"
            onClick={() => {
              setPendingQuery("");
              setRelatedOnly(false);
              setPendingStatus("全部状态");
              setPendingWho("全部");
              setPendingCook("全部");
              setPendingNote("全部");
              setPendingWhen("全部");
              setPendingSize("全部");
              setPendingHands("全部");
              setPendingMeal("全部");
              setPendingShop("全部");
              setPendingReply("全部");
              setPendingProgress("全部");
              setPendingDeclined("全部");
            }}
            className="mt-3 min-h-11 px-5 py-2"
          >
            看全部待做
          </Btn>
        </div>
      ) : (
      <div className="mt-5 space-y-5">
        {visibleOrders.map((o, oi) => {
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
                        {dishImage(it.image, it.dishName) ? (
                          <img
                            src={dishImage(it.image, it.dishName)}
                            alt={`${it.dishName}成品图`}
                            loading="lazy" decoding="async"
                            className="size-11 shrink-0 rounded-full object-cover ring-1 ring-line"
                          />
                        ) : (
                          <span
                            aria-hidden
                            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-soft text-xl"
                          >
                            {dishIcon(it.dishName)}
                          </span>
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
                            {it.minutes != null && it.minutes > 0 ? `约${it.minutes}分钟` : ""}
                            {it.note ? ` · ${it.note}` : ""}
                            {it.steps ? " · 点看做法" : ""}
                          </span>
                          {it.done ? (
                            it.cook ? (
                              <span className="block text-sm font-medium text-dim">
                                {isCook(it) ? "你做的" : `${it.cook}做的`}
                              </span>
                            ) : null
                          ) : (
                            <span
                              className={`mt-0.5 block text-sm font-bold ${
                                it.cook ? "text-leaf" : it.declined ? "text-tomato" : "text-dim"
                              }`}
                            >
                              {responseText(it)}
                            </span>
                          )}
                        </button>
                      </div>
                      {!it.done && (
                        <div className="flex flex-wrap items-center gap-2 pb-2 pl-14">
                          {!isCook(it) && (
                            <Btn
                              variant={it.cook || (it.declined && !isOwner(it)) ? "outline" : "soft"}
                              ariaLabel={`${it.cook || (it.declined && !isOwner(it)) ? "我来接手" : "我来做"}${it.dishName}`}
                              disabled={claim.isPending}
                              onClick={() => claim.mutate(it.id)}
                              className="min-h-11 px-4 py-2 text-sm"
                            >
                              {it.cook || (it.declined && !isOwner(it)) ? "我来接手" : "我来做"}
                            </Btn>
                          )}
                          {!it.declined && (isCook(it) || (isOwner(it) && !it.cook)) && (
                            <Btn
                              variant="ghost"
                              ariaLabel={`这顿做不了${it.dishName}`}
                              disabled={decline.isPending}
                              onClick={() => decline.mutate(it.id)}
                              className="min-h-11 px-3 py-2 text-sm text-dim"
                            >
                              这顿做不了
                            </Btn>
                          )}
                          {isCook(it) && <span className="text-sm font-bold text-leaf">已接单</span>}
                        </div>
                      )}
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
                      {shop.size > boughtCount && (
                        <Btn
                          variant="outline"
                          className="mb-2 min-h-11 px-4 py-2 text-sm"
                          onClick={() =>
                            void copyShop(
                              `${dateLabel(o.mealDate)}${o.meal}买菜清单（还没买）`,
                              [...shop.entries()]
                                .filter(([ing]) => !o.checkedIngredients.includes(ing))
                                .map(([ing, n]) => (n > 1 ? `${ing} ×${n}` : ing)),
                            )
                          }
                        >
                          复制还没买的
                        </Btn>
                      )}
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
                        开做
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
      )}

      <Sheet
        open={pendingFilterOpen}
        onClose={() => setPendingFilterOpen(false)}
        title="筛选待做"
        footer={
          <div className="flex items-center gap-3">
            <Btn
              variant="soft"
              disabled={pendingAdvancedCount === 0}
              onClick={clearPendingAdvanced}
              className="min-h-12 flex-1 px-4 py-3 text-base"
            >
              清空筛选
            </Btn>
            <Btn onClick={() => setPendingFilterOpen(false)} className="min-h-12 flex-[2] px-4 py-3 text-base">
              看 {visibleOrders.length} 单
            </Btn>
          </div>
        }
      >
        <div className="space-y-4 pb-2">
          {[...new Set(scopedOrders.map((o) => o.orderedBy).filter(Boolean))].length > 1 && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">谁点的</p>
              <PillGroup
                label="按谁点的看待做"
                layoutId="pending-who-pill"
                options={["全部", ...[...new Set(scopedOrders.map((o) => o.orderedBy).filter(Boolean))]]}
                value={pendingWho}
                labelOf={(opt) => (opt === me.name ? "你" : opt)}
                onChange={setPendingWho}
              />
            </div>
          )}
          {pendingCookNames.length + (hasHandover ? 1 : 0) > 1 && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">谁做的</p>
              <PillGroup
                label="按谁做的看待做"
                layoutId="pending-cook-pill"
                options={["全部", ...pendingCookNames, ...(hasHandover ? ["等接手"] : [])]}
                value={pendingCook}
                labelOf={(opt) => (opt === me.name ? "你" : opt)}
                onChange={setPendingCook}
              />
            </div>
          )}
          {scopedOrders.some((o) => (o.note ?? "").trim() !== "" || o.items.some((i) => (i.note ?? "").trim() !== "")) &&
            scopedOrders.some((o) => (o.note ?? "").trim() === "" && o.items.every((i) => (i.note ?? "").trim() === "")) && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">有没有备注</p>
              <PillGroup
                label="看待做的有没备注"
                layoutId="pending-note-pill"
                options={["全部", "有备注", "没备注"]}
                value={pendingNote}
                onChange={setPendingNote}
              />
            </div>
          )}
          {scopedOrders.some((o) => o.mealDate <= dateStr(new Date())) && scopedOrders.some((o) => o.mealDate > dateStr(new Date())) && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">哪天吃</p>
              <PillGroup
                label="看待做的是哪天的"
                layoutId="pending-when-pill"
                options={["全部", "今天及以前", "以后"]}
                value={pendingWhen}
                onChange={setPendingWhen}
              />
            </div>
          )}
          {scopedOrders.some((o) => o.items.length <= 1) && scopedOrders.some((o) => o.items.length > 1) && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">几道菜</p>
              <PillGroup
                label="看待做有几道菜"
                layoutId="pending-size-pill"
                options={["全部", "就一道", "两道以上"]}
                value={pendingSize}
                onChange={setPendingSize}
              />
            </div>
          )}
          {scopedOrders.some((o) => handsOf(o) <= 1) && scopedOrders.some((o) => handsOf(o) > 1) && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">几个人做</p>
              <PillGroup
                label="看待做是几个人做"
                layoutId="pending-hands-pill"
                options={["全部", "一个人做", "多人分担"]}
                value={pendingHands}
                onChange={setPendingHands}
              />
            </div>
          )}
          {[...new Set(scopedOrders.map((o) => o.meal))].length > 1 && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">哪一餐</p>
              <PillGroup
                label="按哪一餐看待做"
                layoutId="pending-meal-pill"
                options={["全部", ...MEALS.filter((m) => scopedOrders.some((o) => o.meal === m))]}
                value={pendingMeal}
                onChange={setPendingMeal}
              />
            </div>
          )}
          {scopedOrders.some((o) => shopStateOf(o) === "还没买齐") && scopedOrders.some((o) => shopStateOf(o) === "食材买齐了") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">食材买齐没</p>
              <PillGroup
                label="看待做的食材买齐没"
                layoutId="pending-shop-pill"
                options={["全部", "还没买齐", "食材买齐了"]}
                value={pendingShop}
                onChange={setPendingShop}
              />
            </div>
          )}
          {scopedOrders.some((o) => replyStateOf(o) === "还有菜没人做") && scopedOrders.some((o) => replyStateOf(o) === "都安排好了") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">安排好没</p>
              <PillGroup
                label="看待做安排好没"
                layoutId="pending-reply-pill"
                options={["全部", "还有菜没人做", "都安排好了"]}
                value={pendingReply}
                onChange={setPendingReply}
              />
            </div>
          )}
          {scopedOrders.some((o) => progressStateOf(o) === "还没开做") && scopedOrders.some((o) => progressStateOf(o) === "有菜做完了") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">开做没</p>
              <PillGroup
                label="看待做开做没"
                layoutId="pending-progress-pill"
                options={["全部", "还没开做", "有菜做完了"]}
                value={pendingProgress}
                onChange={setPendingProgress}
              />
            </div>
          )}
          {scopedOrders.some((o) => declinedStateOf(o) === "有人做不了") && scopedOrders.some((o) => declinedStateOf(o) === "没人说做不了") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">有人说做不了</p>
              <PillGroup
                label="看待做有没有人做不了"
                layoutId="pending-declined-pill"
                options={["全部", "有人做不了", "没人说做不了"]}
                value={pendingDeclined}
                onChange={setPendingDeclined}
              />
            </div>
          )}
        </div>
      </Sheet>
    </div>
  );
}


type DishForm = {
  id: number | null;
  name: string;
  category: Category;
  ingredients: string;
  steps: string;
  minutes: number;
  spice: number;
  owner: string;
  ownerId: number | null;
  image: string;
};

function QuickAddSheet({
  open,
  onClose,
  me,
  members,
  dishes,
  onSaved,
  onWriteDetail,
}: {
  open: boolean;
  onClose: () => void;
  me: { id: number; name: string };
  members: Member[];
  dishes: Dish[];
  onSaved: (r: { added: string[]; skipped: string[]; failed: string[]; owner: string }) => void;
  onWriteDetail: () => void;
}) {
  const [mode, setMode] = useState<"pick" | "type">("pick");
  const [ownerKey, setOwnerKey] = useState(`m-${me.id}`);
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [text, setText] = useState("");
  const [hidden, setHidden] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [pickQuery, setPickQuery] = useState("");
  const [pickCat, setPickCat] = useState<"全部" | Category>("全部");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setOwnerKey(`m-${me.id}`);
    setOwnerOpen(false);
    setError("");
    setHidden([]);
    setPicked([]);
  }, [open, me.id]);

  const ownerChoices = useMemo(
    () => [
      ...(members.some((m) => m.id === me.id)
        ? members.map((m) => ({
            key: `m-${m.id}`,
            id: m.id as number | null,
            name: m.name,
            label: m.id === me.id ? `我（${m.name}）` : m.name,
          }))
        : [
            { key: `m-${me.id}`, id: me.id as number | null, name: me.name, label: `我（${me.name}）` },
            ...members.map((m) => ({ key: `m-${m.id}`, id: m.id as number | null, name: m.name, label: m.name })),
          ]),
      { key: "unsigned", id: null as number | null, name: "", label: "未署名" },
    ],
    [members, me.id, me.name],
  );
  const owner = ownerChoices.find((c) => c.key === ownerKey) ?? ownerChoices[0];
  const ownerId = owner.id;
  const ownerName = owner.name;

  const ownedKeys = useMemo(() => {
    const mine = dishes.filter((d) => {
      if (ownerId == null) return d.ownerId == null && d.owner === "";
      return d.ownerId === ownerId || (d.ownerId == null && d.owner === ownerName);
    });
    return new Set(mine.map((d) => dishKey(d.name)));
  }, [dishes, ownerId, ownerName]);

  const rows = useMemo(() => {
    const seen = new Set<string>();
    const out: (QuickDish & { dup: boolean })[] = [];
    for (const n of parseQuickAdd(text)) {
      const d = quickDish(n);
      const key = dishKey(d.name);
      if (seen.has(key) || hidden.includes(key)) continue;
      seen.add(key);
      out.push({ ...d, dup: ownedKeys.has(key) });
    }
    return out;
  }, [text, hidden, ownedKeys]);
  const fresh = rows.filter((r) => !r.dup);

  const pickList = useMemo(() => {
    const q = normalizeName(pickQuery);
    return RECIPE_LIBRARY.filter((c) => {
      if (pickCat !== "全部" && c.category !== pickCat) return false;
      if (!q) return true;
      return (
        normalizeName(c.name).includes(q) ||
        normalizeName(c.ingredients).includes(q) ||
        (c.aliases ?? []).some((a) => normalizeName(a).includes(q))
      );
    });
  }, [pickQuery, pickCat]);

  const pickedFresh = picked.filter((n) => !ownedKeys.has(dishKey(n)));
  const togglePick = (name: string) => {
    if (ownedKeys.has(dishKey(name))) return;
    setError("");
    if (picked.includes(name)) {
      setPicked(picked.filter((x) => x !== name));
      return;
    }
    setPicked([...picked, name]);
  };

  const count = mode === "pick" ? pickedFresh.length : fresh.length;

  const submit = async () => {
    if (busy || count === 0) return;
    setBusy(true);
    setError("");
    const payload =
      mode === "pick"
        ? RECIPE_LIBRARY.filter((c) => pickedFresh.includes(c.name)).map((c) => ({
            name: c.name,
            category: c.category,
            ingredients: "",
            steps: "",
            minutes: 0,
            spice: -1,
          }))
        : fresh.map((r) => ({
            name: r.name,
            category: r.category,
            ingredients: r.ingredients,
            steps: r.steps,
            minutes: r.minutes,
            spice: r.spice,
          }));
    try {
      const res = { added: [] as string[], skipped: [] as string[], failed: [] as string[] };
      for (let i = 0; i < payload.length; i += 30) {
        const part = await api.addDishes(
          owner.id != null
            ? { dishes: payload.slice(i, i + 30), ownerId: owner.id, owner: owner.name }
            : { dishes: payload.slice(i, i + 30), ownerId: null },
        );
        res.added.push(...part.added);
        res.skipped.push(...part.skipped);
        res.failed.push(...part.failed);
      }
      setText("");
      setHidden([]);
      setPicked([]);
      onSaved({ ...res, owner: owner.name });
    } catch (e) {
      setError(e instanceof Error ? e.message : "没加上，再试一次。");
    } finally {
      setBusy(false);
    }
  };

  const ownerText = owner.id == null ? "未署名" : owner.label;
  const label = busy
    ? "加着…"
    : count > 0
      ? owner.id === null
        ? `加 ${count} 道拿手菜`
        : owner.id === me.id
          ? `加 ${count} 道进我的菜谱`
          : `加 ${count} 道进${owner.name}的菜谱`
      : mode === "pick"
        ? "先勾几道会做的"
        : rows.length > 0
          ? "这些都在菜谱里了"
          : text.trim()
            ? "没有要加的菜"
            : "先写菜名";

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="加拿手菜"
      panelClassName="h-[88dvh]"
      footer={
        <div className="pb-3">
          <Btn
            disabled={busy || count === 0}
            onClick={() => void submit()}
            className="h-14 w-full text-lg font-extrabold"
          >
            {label}
          </Btn>
          <button
            type="button"
            onClick={onWriteDetail}
            className="mt-1 flex min-h-11 w-full cursor-pointer items-center justify-center text-sm font-bold text-dim"
          >
            要写详细做法、传照片？用详细表单写一道
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <button
            type="button"
            aria-expanded={ownerOpen}
            onClick={() => setOwnerOpen(!ownerOpen)}
            className="flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-full bg-soft px-4 text-sm font-bold text-ink"
          >
            <span className="truncate">加进：{ownerText}</span>
            <span className="shrink-0 text-tomato">{ownerOpen ? "收起" : "换人"}</span>
          </button>
          {ownerOpen && (
            <div role="group" aria-label="加进谁的菜谱" className="mt-2 flex flex-wrap gap-2">
              {ownerChoices.map((c) => {
                const active = c.key === ownerKey;
                return (
                  <button
                    key={c.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      if (c.key !== ownerKey) {
                        setOwnerKey(c.key);
                        setPicked([]);
                        setError("");
                      }
                      setOwnerOpen(false);
                    }}
                    className={`flex min-h-11 cursor-pointer items-center rounded-full px-4 text-base font-bold ${
                      active ? "bg-tomato text-white" : "bg-card text-ink ring-1 ring-line"
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <PillGroup
          label="加菜方式"
          layoutId="quick-mode-pill"
          options={["勾选我会做的", "直接写菜名"]}
          value={mode === "pick" ? "勾选我会做的" : "直接写菜名"}
          onChange={(v) => {
            setMode(v === "勾选我会做的" ? "pick" : "type");
            setError("");
          }}
        />
        {mode === "pick" && (
          <div className="space-y-3">
            <div className="relative">
              <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg text-dim">
                ⌕
              </span>
              <input
                type="search"
                aria-label="搜常见菜"
                placeholder="搜菜名，如：红烧、鱼香"
                value={pickQuery}
                onChange={(e) => setPickQuery(e.target.value)}
                className="h-12 w-full rounded-full bg-soft py-3 pl-11 pr-4 text-base text-ink outline-none ring-1 ring-transparent transition placeholder:text-dim focus:bg-card focus:ring-2 focus:ring-tomato"
              />
            </div>
            <PillGroup
              label="按分类挑"
              layoutId="pick-cat-pill"
              options={["全部", ...CATEGORIES]}
              value={pickCat}
              onChange={(v) => setPickCat(v as "全部" | Category)}
              className="no-scrollbar flex-nowrap overflow-x-auto"
            />
            <p className="text-sm font-medium leading-relaxed text-dim">
              看到自己会做的就点上，不用写做法，选多少都算你的拿手菜。
            </p>
            {pickList.length === 0 ? (
              <p className="py-8 text-center text-base font-medium text-dim">
                没找到这道菜，换「直接写菜名」加上它。
              </p>
            ) : (
              <ul aria-label="常见菜清单" className="grid grid-cols-2 gap-2 pb-2">
                {pickList.map((c) => {
                  const owned = ownedKeys.has(dishKey(c.name));
                  const checked = picked.includes(c.name) && !owned;
                  return (
                    <li key={c.name}>
                      <button
                        type="button"
                        disabled={owned}
                        aria-pressed={checked}
                        aria-label={owned ? `${c.name}，已有` : checked ? `${c.name}，已选` : `勾选${c.name}`}
                        onClick={() => togglePick(c.name)}
                        className={`flex min-h-14 w-full cursor-pointer items-center gap-2 rounded-2xl px-3 py-2 text-left transition-colors disabled:cursor-default ${
                          owned
                            ? "bg-soft text-dim opacity-60"
                            : checked
                              ? "bg-tomato text-white shadow-[0_8px_18px_-10px_rgba(108,43,217,0.7)]"
                              : "bg-soft text-ink ring-1 ring-line"
                        }`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-base font-extrabold">{c.name}</span>
                          <span className={`block text-xs font-bold ${checked ? "text-white/85" : "text-dim"}`}>
                            {owned ? "已有" : c.category}
                          </span>
                        </span>
                        <span
                          aria-hidden
                          className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                            checked ? "bg-white text-tomato" : "bg-card text-dim ring-1 ring-line"
                          }`}
                        >
                          {owned ? "有" : checked ? "✓" : "＋"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
        {mode === "type" && (
          <div className="space-y-4">
            <div>
              <label htmlFor="quick-add" className="mb-2 block text-base font-bold">
                菜名，一行一道
              </label>
              <textarea
                id="quick-add"
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={4}
                maxLength={1200}
                placeholder={"酸菜鱼\n可乐鸡翅\n凉拌木耳"}
                className={`${inputCls} resize-none text-lg leading-relaxed`}
              />
              <p className="mt-2 text-sm font-medium leading-relaxed text-dim">
                顿号、逗号连着写也行。只存你写的菜名和分类，做法、用时、辣度不用现在填。
              </p>
              {rows.length > 30 && (
                <p className="mt-2 text-sm font-semibold text-tomato">
                  这次 {rows.length} 道会分批存好，不用手动拆。
                </p>
              )}
            </div>
            {hidden.length > 0 && (
              <button
                type="button"
                onClick={() => setHidden([])}
                className="flex min-h-11 cursor-pointer items-center rounded-full bg-soft px-4 text-sm font-bold text-ink"
              >
                恢复刚才排除的 {hidden.length} 道
              </button>
            )}
            {rows.length > 0 && (
              <ul aria-label="要加的菜" className="space-y-2">
                {rows.map((r) => {
                  const key = dishKey(r.name);
                  return (
                    <li key={key} className="flex items-center gap-2 rounded-2xl bg-soft px-4 py-2.5">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-base font-bold">{r.name}</span>
                        <span className="block truncate text-sm font-medium text-dim">
                          {r.dup
                            ? owner.id === me.id
                              ? "你的菜谱里已经有了"
                              : owner.id == null
                                ? "未署名的菜里已经有了"
                                : `${owner.name}的菜谱里已经有了`
                            : r.fromLibrary
                              ? `${r.category} · 先存拿手菜，参考做法可之后补`
                              : `${r.category} · 先存名字，之后可补做法`}
                        </span>
                      </span>
                      {!r.dup && (
                        <button
                          type="button"
                          aria-label={`这次不加${r.name}`}
                          onClick={() => setHidden([...hidden, key])}
                          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-lg font-bold text-dim"
                        >
                          ×
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm font-semibold text-tomato">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}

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
          <span className="flex size-full items-center justify-center text-3xl">
            {dishIcon(form.name, form.category)}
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
  me,
  onPublish,
  onKeyChanged,
  published,
}: {
  open: boolean;
  onClose: () => void;
  myName: string;
  me: SessionUser;
  onPublish: (dish: AiRecipe) => Promise<void>;
  onKeyChanged: () => void;
  published: string;
}) {
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [photo, setPhoto] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [publishingName, setPublishingName] = useState("");
  const [hasKey, setHasKey] = useState(me.hasAiKey);
  const [keyDraft, setKeyDraft] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const canChat = me.isSiteOwner || hasKey;
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    if (!open) return;
    setHasKey(me.hasAiKey);
    setError("");
    const t = setTimeout(() => endRef.current?.scrollIntoView({ block: "nearest" }), 80);
    return () => clearTimeout(t);
  }, [open, msgs, busy, me.hasAiKey]);

  const saveOwnKey = async () => {
    const key = keyDraft.trim();
    if (key.length < 8 || savingKey) return;
    setSavingKey(true);
    setError("");
    try {
      await api.setAiKey({ key });
      setKeyDraft("");
      setHasKey(true);
      onKeyChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "没存上，再试一次。");
    } finally {
      setSavingKey(false);
    }
  };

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
      if (e instanceof ApiError && e.code === "need_ai_key") setHasKey(false);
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
        canChat ? (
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
        ) : undefined
      }
    >
      <div className="space-y-4">
        {!canChat && (
          <>
            <p className="text-base font-medium leading-relaxed text-dim">
              AI 菜谱用的是站长部署的 DeepSeek 额度，只给站长本人用。想用 AI，填你自己的 DeepSeek API Key
              （花你自己的额度）；不填就不用 AI，其他功能照常用。
            </p>
            <div>
              <label htmlFor="ai-own-key" className="mb-1.5 block text-base font-bold">
                我的 DeepSeek API Key
              </label>
              <input
                id="ai-own-key"
                name="ai-own-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={keyDraft}
                onChange={(e) => setKeyDraft(e.target.value)}
                placeholder="sk-… 粘贴你自己的 Key"
                maxLength={200}
                className={inputCls}
              />
            </div>
            {error && (
              <p role="alert" className="text-base font-medium text-tomato-deep">
                {error}
              </p>
            )}
            <Btn
              disabled={keyDraft.trim().length < 8 || savingKey}
              onClick={() => void saveOwnKey()}
              className="min-h-13 w-full py-3 text-base font-extrabold"
            >
              {savingKey ? "保存中…" : "保存，开始用 AI"}
            </Btn>
            <p className="text-xs font-medium text-dim">
              Key 加密存在本站数据库里，只用来替你调 AI；到 DeepSeek 开放平台就能创建。
            </p>
          </>
        )}
        {canChat && msgs.length === 0 && (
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
        {canChat && error && (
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
  members,
  me,
  setNotice,
  onKeyChanged,
}: {
  data: State;
  members: Member[];
  me: SessionUser;
  setNotice: (s: string) => void;
  onKeyChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const fail = () => setNotice("没存上，再试一次。");
  const people = members.map((m) => m.name);
  const myName = me.name;
  const myId = me.id;
  const [form, setForm] = useState<DishForm | null>(null);
  const [formError, setFormError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [who, setWho] = useState<string>("全部");
  const [recipeCat, setRecipeCat] = useState<"全部" | Category>("全部");
  const [recipeDetail, setRecipeDetail] = useState<"全部" | "有做法" | "没写做法">("全部");
  const [recipeIngredients, setRecipeIngredients] = useState<"全部" | "有食材" | "没写食材">("全部");
  const [recipePhoto, setRecipePhoto] = useState<"全部" | "有照片" | "没照片">("全部");
  const [recipeFavorite, setRecipeFavorite] = useState<"全部" | "我收藏的" | "没收藏">("全部");
  const [recipeMinutes, setRecipeMinutes] = useState<"全部" | "有用时" | "没写用时">("全部");
  const [recipeSpice, setRecipeSpice] = useState<"全部" | "有辣度" | "没写辣度">("全部");
  const [recipeOrdered, setRecipeOrdered] = useState<"全部" | "点过的" | "还没被点过">("全部");
  const [recipeOften, setRecipeOften] = useState<"全部" | "常点的" | "不常点的">("全部");
  const [recipeRecent, setRecipeRecent] = useState<"全部" | "近7天吃过" | "7天没吃过">("全部");
  const [recipeQuick, setRecipeQuick] = useState<"全部" | "30分钟内" | "超过30分钟">("全部");
  const [recipeComplete, setRecipeComplete] = useState<"全部" | "信息齐了" | "还缺信息">("全部");
  const [query, setQuery] = useState("");
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPublished, setAiPublished] = useState("");
  const [quickOpen, setQuickOpen] = useState(false);
  const [recipeFilterOpen, setRecipeFilterOpen] = useState(false);
  const recipeAdvancedCount = [
    recipeDetail,
    recipeIngredients,
    recipePhoto,
    recipeFavorite,
    recipeMinutes,
    recipeSpice,
    recipeOrdered,
    recipeOften,
    recipeRecent,
    recipeQuick,
    recipeComplete,
  ].filter((v) => v !== "全部").length;
  const clearRecipeAdvanced = () => {
    setRecipeDetail("全部");
    setRecipeIngredients("全部");
    setRecipePhoto("全部");
    setRecipeFavorite("全部");
    setRecipeMinutes("全部");
    setRecipeSpice("全部");
    setRecipeOrdered("全部");
    setRecipeOften("全部");
    setRecipeRecent("全部");
    setRecipeQuick("全部");
    setRecipeComplete("全部");
  };

  const openNewDish = () => {
    setQuickOpen(false);
    setFormError("");
    setForm({
      id: null,
      name: "",
      category: "荤菜",
      ingredients: "",
      steps: "",
      minutes: 0,
      spice: -1,
      owner: myName,
      ownerId: myId,
      image: "",
    });
  };
  const fillRecipe = (c: CatalogDish) => {
    if (!form) return;
    const typed = form.name.trim();
    const keepName = normalizeName(typed).length >= normalizeName(c.name).length;
    setForm({
      ...form,
      name: keepName ? typed : c.name,
      category: c.category,
      ingredients: c.ingredients,
      steps: c.steps,
      minutes: c.minutes,
      spice: c.spice,
    });
  };
  const nameHits = useMemo(() => {
    const name = form?.name.trim() ?? "";
    if (!form || form.steps.trim() || !name) return [];
    return suggestRecipes(name, 4);
  }, [form?.name, form?.id, form?.steps]);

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
        ownerId: f.ownerId,
        image: f.image,
      };
      return f.id != null ? await api.updateDish({ id: f.id, ...payload }) : await api.addDish(payload);
    },
    onSuccess: (_r, f) => {
      setForm(null);
      setNotice(
        f.id != null
          ? "改好了。"
          : f.owner
            ? `已加入${f.owner === myName ? "你" : f.owner}的拿手菜，家人可以点了。`
            : "已加入拿手菜，家人可以点了。",
      );
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "没存上，再试一次。"),
    onSettled: invalidate,
  });
  const addCatalog = useMutation({
    mutationFn: (c: CatalogDish) =>
      api.addDish({
        name: c.name,
        category: c.category,
        ingredients: "",
        steps: "",
        minutes: 0,
        spice: -1,
        ownerId: myId,
        owner: myName,
      }),
    onSuccess: (_r, c) => setNotice(`已加入你的拿手菜：${c.name}，家人可以点了。`),
    onError: (e) => setNotice(e instanceof Error ? e.message : "没存上，再试一次。"),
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
  const merge = useMutation({
    mutationFn: (v: { keep: Dish; drop: Dish }) => api.mergeDish({ keepId: v.keep.id, dropId: v.drop.id }),
    onSuccess: (_r, v) => setNotice(`「${v.drop.name}」合并进「${v.keep.name}」了，点单记录也一起带过去了。`),
    onError: fail,
    onSettled: invalidate,
  });
  const claimUnsigned = useMutation({
    mutationFn: (d: Dish) =>
      api.updateDish({
        id: d.id,
        name: d.name,
        category: d.category,
        ingredients: d.ingredients,
        steps: d.steps,
        minutes: d.minutes,
        spice: d.spice,
        owner: myName,
        ownerId: myId,
      }),
    onSuccess: (_r, d) => setNotice(`「${d.name}」记到你名下了，家人点它就是你来回应。`),
    onError: (e) => setNotice(e instanceof Error ? e.message : "没存上，再试一次。"),
    onSettled: invalidate,
  });
  const publishAi = async (dish: AiRecipe) => {
    await api.addDish({ ...dish, ownerId: myId, owner: myName, image: "" });
    setAiPublished(dish.name);
    setNotice(`${dish.name} 已发布到${myName}的菜谱。`);
    await invalidate();
  };

  const myKeys = new Set(data.dishes.filter((d) => belongsTo(d, me)).map((d) => dishKey(d.name)));
  const notYet = CATALOG.filter((c) => !myKeys.has(dishKey(c.name)));

  const ownerRank = (owner: string) => {
    const i = people.indexOf(owner);
    if (i >= 0) return i;
    return owner === "" ? people.length + 1 : people.length;
  };
  const q = query.trim();
  const matchWho = (d: Dish) => {
    if (who === "全部") return true;
    if (who === "未署名") return d.owner === "";
    const m = members.find((x) => x.name === who);
    if (m) return belongsTo(d, m);
    return d.owner === who;
  };
  const scopedByWho = data.dishes.filter(matchWho);
  const scopedByCat = scopedByWho.filter((d) => recipeCat === "全部" || d.category === recipeCat);
  const withStepsCount = scopedByCat.filter((d) => d.steps.trim() !== "").length;
  const withoutStepsCount = scopedByCat.length - withStepsCount;
  const scopedByDetail = scopedByCat.filter(
    (d) => recipeDetail === "全部" || (recipeDetail === "有做法" ? d.steps.trim() !== "" : d.steps.trim() === ""),
  );
  const withIngredientsCount = scopedByDetail.filter((d) => d.ingredients.trim() !== "").length;
  const withoutIngredientsCount = scopedByDetail.length - withIngredientsCount;
  const scopedByIngredients = scopedByDetail.filter(
    (d) =>
      recipeIngredients === "全部" ||
      (recipeIngredients === "有食材" ? d.ingredients.trim() !== "" : d.ingredients.trim() === ""),
  );
  const withPhotoCount = scopedByIngredients.filter((d) => d.image.trim() !== "").length;
  const withoutPhotoCount = scopedByIngredients.length - withPhotoCount;
  const scopedByPhoto = scopedByIngredients.filter(
    (d) => recipePhoto === "全部" || (recipePhoto === "有照片" ? d.image.trim() !== "" : d.image.trim() === ""),
  );
  const favoriteCount = scopedByPhoto.filter((d) => d.favorite).length;
  const notFavoriteCount = scopedByPhoto.length - favoriteCount;
  const scopedByFavorite = scopedByPhoto.filter(
    (d) => recipeFavorite === "全部" || (recipeFavorite === "我收藏的" ? d.favorite : !d.favorite),
  );
  const withMinutesCount = scopedByFavorite.filter((d) => d.minutes > 0).length;
  const withoutMinutesCount = scopedByFavorite.length - withMinutesCount;
  const scopedByMinutes = scopedByFavorite.filter(
    (d) => recipeMinutes === "全部" || (recipeMinutes === "有用时" ? d.minutes > 0 : d.minutes <= 0),
  );
  const withSpiceCount = scopedByMinutes.filter((d) => d.spice >= 0).length;
  const withoutSpiceCount = scopedByMinutes.length - withSpiceCount;
  const scopedBySpice = scopedByMinutes.filter(
    (d) => recipeSpice === "全部" || (recipeSpice === "有辣度" ? d.spice >= 0 : d.spice < 0),
  );
  const orderedCount = scopedBySpice.filter((d) => d.timesOrdered > 0).length;
  const neverOrderedCount = scopedBySpice.length - orderedCount;
  const scopedByOrdered = scopedBySpice.filter(
    (d) => recipeOrdered === "全部" || (recipeOrdered === "点过的" ? d.timesOrdered > 0 : d.timesOrdered <= 0),
  );
  const oftenCount = scopedByOrdered.filter((d) => d.timesOrdered >= 2).length;
  const seldomCount = scopedByOrdered.length - oftenCount;
  const scopedByOften = scopedByOrdered.filter(
    (d) => recipeOften === "全部" || (recipeOften === "常点的" ? d.timesOrdered >= 2 : d.timesOrdered < 2),
  );
  const lastEatenAt = new Map<string, string>();
  for (const o of data.orders) {
    if (o.status !== "开饭了") continue;
    for (const i of o.items) {
      const k = i.dishId != null ? `id-${i.dishId}` : `name-${i.dishName}`;
      if (!lastEatenAt.has(k) || o.mealDate > lastEatenAt.get(k)!) lastEatenAt.set(k, o.mealDate);
    }
  }
  const eatenRecently = (d: Dish) => {
    const last = lastEatenAt.get(`id-${d.id}`) ?? lastEatenAt.get(`name-${d.name}`);
    if (!last) return false;
    const days = Math.round((Date.parse(dateStr(new Date())) - Date.parse(last)) / 86400000);
    return days >= 0 && days <= 6;
  };
  const recentCount = scopedByOften.filter(eatenRecently).length;
  const notRecentCount = scopedByOften.length - recentCount;
  const scopedByRecent = scopedByOften.filter(
    (d) => recipeRecent === "全部" || (recipeRecent === "近7天吃过" ? eatenRecently(d) : !eatenRecently(d)),
  );
  const quickCount = scopedByRecent.filter((d) => d.minutes > 0 && d.minutes <= 30).length;
  const slowCount = scopedByRecent.filter((d) => d.minutes > 30).length;
  const scopedByQuick = scopedByRecent.filter(
    (d) =>
      recipeQuick === "全部" ||
      (recipeQuick === "30分钟内" ? d.minutes > 0 && d.minutes <= 30 : d.minutes > 30),
  );
  const recipeCompleteCount = scopedByQuick.filter(
    (d) => d.steps.trim() !== "" && d.ingredients.trim() !== "" && d.minutes > 0 && d.spice >= 0,
  ).length;
  const recipeIncompleteCount = scopedByQuick.length - recipeCompleteCount;
  const shownDishes = scopedByQuick
    .filter(
      (d) =>
        recipeComplete === "全部" ||
        (recipeComplete === "信息齐了"
          ? d.steps.trim() !== "" && d.ingredients.trim() !== "" && d.minutes > 0 && d.spice >= 0
          : d.steps.trim() === "" || d.ingredients.trim() === "" || d.minutes <= 0 || d.spice < 0),
    )
    .filter((d) => q === "" || d.name.includes(q) || d.ingredients.includes(q))
    .slice()
    .sort((a, b) => ownerRank(a.owner) - ownerRank(b.owner));
  const dupGroups = (() => {
    const byKey = new Map<string, Dish[]>();
    for (const d of data.dishes) {
      const ownerKey = d.ownerId != null ? `id-${d.ownerId}` : `name-${d.owner}`;
      const key = `${ownerKey}|${dishKey(d.name)}`;
      byKey.set(key, [...(byKey.get(key) ?? []), d]);
    }
    return [...byKey.values()].filter((g) => g.length > 1);
  })();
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
            onClick={() => setQuickOpen(true)}
            ariaLabel="快速加菜"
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
          labelOf={(name) => (name === "全部" ? "全部" : name === myName ? "你" : name)}
          className="no-scrollbar flex-nowrap overflow-x-auto"
        />
      </div>

      {data.dishes.some((d) => d.owner === "") && (
        <p className="mt-2 text-sm font-medium text-dim">未署名的菜还没分人，点开看看是谁会做。</p>
      )}

      {data.dishes.length > 0 && (
        <div className="mt-3 flex items-center gap-2">
          <PillGroup
            label="菜谱按分类看"
            layoutId="recipe-cat-pill"
            options={["全部", ...CATEGORIES]}
            value={recipeCat}
            onChange={(v) => setRecipeCat(v as "全部" | Category)}
            className="no-scrollbar min-w-0 flex-1 flex-nowrap overflow-x-auto"
          />
          <Btn
            variant={recipeAdvancedCount > 0 ? "primary" : "outline"}
            ariaLabel={recipeAdvancedCount > 0 ? `更多筛选，已选${recipeAdvancedCount}项` : "更多筛选"}
            ariaExpanded={recipeFilterOpen}
            onClick={() => setRecipeFilterOpen(true)}
            className="min-h-11 shrink-0 px-4 py-2.5 text-base"
          >
            筛选{recipeAdvancedCount > 0 ? `·已选${recipeAdvancedCount}项` : ""}
          </Btn>
        </div>
      )}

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

      {dupGroups.length > 0 && (
        <div className="mt-4 rounded-[24px] bg-card p-4 shadow-sm ring-1 ring-line">
          <p className="text-base font-extrabold">有重复的拿手菜</p>
          <p className="mt-1 text-sm font-medium text-dim">同一个人名下像同一道菜的，合并后只留一道，做法、收藏和点单记录都会带过去。</p>
          <ul className="mt-3 space-y-2">
            {dupGroups.map((g) => {
              const keep = g.slice().sort((x, y) => Number(Boolean(y.steps)) - Number(Boolean(x.steps)) || y.timesOrdered - x.timesOrdered || x.id - y.id)[0]!;
              return g.filter((d) => d.id !== keep.id).map((drop) => (
                <li key={`${keep.id}-${drop.id}`} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-bold">{keep.owner || "未署名"}：{keep.name} / {drop.name}</span>
                  <Btn variant="soft" ariaLabel={`把${drop.name}合并进${keep.name}`} disabled={merge.isPending} onClick={() => merge.mutate({ keep, drop })} className="min-h-11 shrink-0 px-3 py-2 text-sm">合并</Btn>
                </li>
              ));
            })}
          </ul>
        </div>
      )}

      {data.dishes.length === 0 && (
        <p className="py-10 text-center text-lg font-medium text-dim">
          还没有自家菜谱。
          <br />
          点右上「＋ 加菜」，勾选或写下你会做的菜。
        </p>
      )}
      {data.dishes.length > 0 && shownDishes.length === 0 && (
        <div className="py-10 text-center">
          <p className="text-lg font-medium text-dim">
            {q !== ""
              ? `没搜到「${q}」，换个词试试。`
              : recipeComplete !== "全部"
                ? recipeComplete === "信息齐了"
                  ? "这一范围里还没有做法、食材、用时、辣度都写齐的菜，换个看法试试。"
                  : "这一范围里的菜信息都写齐了，换个看法试试。"
                : recipeQuick !== "全部"
                ? recipeQuick === "30分钟内"
                  ? "这一范围里没有写了用时且30分钟内能做好的菜，换个看法试试。"
                  : "这一范围里没有写了用时且超过30分钟的菜，换个看法试试。"
                : recipeRecent !== "全部"
                ? recipeRecent === "近7天吃过"
                  ? "这一范围里的菜近7天都还没吃过，换个看法试试。"
                  : "这一范围里的菜近7天都吃过了，换个看法试试。"
                : recipeOften !== "全部"
                ? recipeOften === "常点的"
                  ? "这一范围里还没有点过2次以上的菜，换个看法试试。"
                  : "这一范围里的菜都常点，换个看法试试。"
                : recipeOrdered !== "全部"
                ? recipeOrdered === "点过的"
                  ? "这一范围里的菜家人还没点过，换个看法试试。"
                  : "这一范围里的菜家人都点过了，换个看法试试。"
                : recipeSpice !== "全部"
                ? `${who === "全部" ? "家里" : who}没有${recipeSpice}的菜，换个看法试试。`
              : recipeMinutes !== "全部"
                ? `${who === "全部" ? "家里" : who}没有${recipeMinutes}的菜，换个看法试试。`
                : recipeFavorite !== "全部"
                ? recipeFavorite === "我收藏的"
                  ? "你还没有收藏这一范围里的菜，点菜名右边的星星就能收藏。"
                  : "这一范围里的菜你都收藏了，换个看法试试。"
                : recipePhoto !== "全部"
                ? `${who === "全部" ? "家里" : who}没有${recipePhoto}的菜，换个看法试试。`
                : recipeIngredients !== "全部"
                  ? `${who === "全部" ? "家里" : who}没有${recipeIngredients}的菜，换个看法试试。`
                  : recipeDetail !== "全部"
                  ? `${who === "全部" ? "家里" : who}没有${recipeDetail}的菜，换个看法试试。`
                  : recipeCat !== "全部"
                    ? `${who === "全部" ? "家里" : who}还没有${recipeCat}，换个分类或加一道吧。`
                    : `${who}名下还没有菜，加一道吧。`}
          </p>
          <Btn
            variant="soft"
            ariaLabel="清空菜谱筛选，看全家拿手菜"
            onClick={() => {
              setQuery("");
              setWho("全部");
              setRecipeCat("全部");
              setRecipeDetail("全部");
              setRecipeIngredients("全部");
              setRecipePhoto("全部");
              setRecipeFavorite("全部");
              setRecipeMinutes("全部");
              setRecipeSpice("全部");
              setRecipeOrdered("全部");
              setRecipeOften("全部");
              setRecipeRecent("全部");
              setRecipeQuick("全部");
              setRecipeComplete("全部");
            }}
            className="mt-3 min-h-11 px-5 py-2.5 text-sm"
          >
            清空筛选，看全部{data.dishes.length}道
          </Btn>
        </div>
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
                        className="flex size-14 shrink-0 items-center justify-center rounded-2xl text-3xl"
                        style={{ backgroundColor: c.bg }}
                      >
                        {dishIcon(d.name, d.category)}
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
                        {d.category}
                        {d.minutes > 0 ? ` · 约${d.minutes}分钟` : ""}
                        {d.spice >= 0 ? ` · ${SPICE[d.spice] ?? "不辣"}` : ""}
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
                      <div className="flex flex-wrap gap-2 pt-3">
                        {d.owner === "" && d.ownerId == null && (
                          <Btn
                            ariaLabel={`这道我会做，把${d.name}记到我名下`}
                            disabled={claimUnsigned.isPending}
                            onClick={() => claimUnsigned.mutate(d)}
                            className="min-h-11 px-4 py-2 text-base"
                          >
                            这道我会做
                          </Btn>
                        )}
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
                              ownerId: d.ownerId ?? members.find((m) => m.name === d.owner)?.id ?? null,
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
          <SectionHead title="家常推荐" sub="加进你的拿手菜" />
          <Reveal className="mt-4">
            <div className="rounded-[24px] bg-card px-5 py-2 shadow-sm ring-1 ring-line">
              <ul>
                {notYet.map((c, idx) => (
                  <li key={c.name}>
                    {idx > 0 && <div className="border-t border-line" />}
                    <div className="flex items-center gap-3 py-3">
                      {dishImage(undefined, c.name) ? (
                        <img
                          src={dishImage(undefined, c.name)}
                          alt={`${c.name}成品图`}
                          loading="lazy" decoding="async"
                          className="size-11 shrink-0 rounded-xl object-cover ring-1 ring-line"
                        />
                      ) : (
                        <span
                          aria-hidden
                          className="flex size-11 shrink-0 items-center justify-center rounded-xl text-xl"
                          style={{ backgroundColor: CAT_STYLE[c.category].bg }}
                        >
                          {dishIcon(c.name, c.category)}
                        </span>
                      )}
                      <span className="min-w-0 flex-1 truncate text-lg font-bold">
                        {c.name}
                        <span className="ml-2 text-sm font-medium text-dim">
                          {c.category} · 约{c.minutes}分钟
                        </span>
                      </span>
                      <Btn
                        variant="outline"
                        ariaLabel={`把${c.name}加入我的拿手菜`}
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
              {nameHits.length > 0 && (
                <div
                  role="group"
                  aria-label="采用参考做法"
                  aria-live="polite"
                  className="mt-2 flex flex-wrap items-center gap-1.5"
                >
                  <span className="text-sm font-medium text-dim">参考做法：</span>
                  {nameHits.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      aria-label={`采用${c.name}的参考做法`}
                      onClick={() => fillRecipe(c)}
                      className="flex min-h-11 cursor-pointer items-center rounded-full bg-soft px-3.5 text-sm font-bold text-ink"
                    >
                      {c.name}
                    </button>
                  ))}
                  <span className="w-full text-xs font-medium text-dim">
                    来自内置家常菜，填进去后按自家口味改。
                  </span>
                </div>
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
                onChange={(v) => {
                  if (v === "未署名") {
                    setForm({ ...form, owner: "", ownerId: null });
                    return;
                  }
                  const m = members.find((x) => x.name === v);
                  setForm({ ...form, owner: v, ownerId: m ? m.id : null });
                }}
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
                  大概几分钟（选填）
                </label>
                <input
                  id="dish-minutes"
                  name="dish-minutes"
                  min={1}
                  max={600}
                  type="number"
                  placeholder="未填"
                  value={form.minutes > 0 ? form.minutes : ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    setForm({ ...form, minutes: v === "" ? 0 : Math.min(600, Math.max(1, Number(v) || 1)) });
                  }}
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
                <p className="mb-2.5 text-base font-bold">辣度（选填）</p>
                <PillGroup
                  label="辣度"
                  layoutId="dish-spice-pill"
                  options={["未填", ...SPICE]}
                  value={form.spice >= 0 ? (SPICE[form.spice] ?? "未填") : "未填"}
                  onChange={(v) => setForm({ ...form, spice: v === "未填" ? -1 : SPICE.indexOf(v) })}
                />
              </div>
            </div>
          </div>
        )}
      </Sheet>

      <QuickAddSheet
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        me={{ id: myId, name: myName }}
        members={members}
        dishes={data.dishes}
        onWriteDetail={openNewDish}
        onSaved={(r) => {
          setQuickOpen(false);
          const who = r.owner ? `${r.owner === myName ? "你" : r.owner}的` : "";
          const parts = [
            r.added.length > 0 ? `已加入${who}拿手菜 ${r.added.length} 道，家人可以点了` : "没加新的",
          ];
          if (r.skipped.length > 0) parts.push(`${r.skipped.length} 道本来就有`);
          if (r.failed.length > 0) parts.push(`${r.failed.length} 道没加上`);
          setNotice(`${parts.join("，")}。`);
          void invalidate();
        }}
      />

      <AiRecipeSheet
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        myName={myName}
        me={me}
        onPublish={publishAi}
        onKeyChanged={onKeyChanged}
        published={aiPublished}
      />

      <Sheet
        open={recipeFilterOpen}
        onClose={() => setRecipeFilterOpen(false)}
        title="筛选菜谱"
        footer={
          <div className="flex items-center gap-3">
            <Btn
              variant="soft"
              disabled={recipeAdvancedCount === 0}
              onClick={clearRecipeAdvanced}
              className="min-h-12 flex-1 px-4 py-3 text-base"
            >
              清空筛选
            </Btn>
            <Btn onClick={() => setRecipeFilterOpen(false)} className="min-h-12 flex-[2] px-4 py-3 text-base">
              看 {shownDishes.length} 道菜
            </Btn>
          </div>
        }
      >
        <div className="space-y-4 pb-2">
          {data.dishes.length > 0 && ((withStepsCount > 0 && withoutStepsCount > 0) || recipeDetail !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">有没有做法</p>
              <PillGroup
                label="菜谱按有没有做法看"
                layoutId="recipe-detail-pill"
                options={["全部", "有做法", "没写做法"]}
                value={recipeDetail}
                onChange={(v) => setRecipeDetail(v as "全部" | "有做法" | "没写做法")}
              />
            </div>
          )}
          {data.dishes.length > 0 &&
            ((withIngredientsCount > 0 && withoutIngredientsCount > 0) || recipeIngredients !== "全部") && (
              <div>
                <p className="mb-1.5 text-sm font-bold text-dim">有没有食材</p>
                <PillGroup
                  label="菜谱按有没有食材看"
                  layoutId="recipe-ingredients-pill"
                  options={["全部", "有食材", "没写食材"]}
                  value={recipeIngredients}
                  onChange={(v) => setRecipeIngredients(v as "全部" | "有食材" | "没写食材")}
                />
              </div>
            )}
          {data.dishes.length > 0 && ((withPhotoCount > 0 && withoutPhotoCount > 0) || recipePhoto !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">有没有自家照片</p>
              <PillGroup
                label="菜谱按有没有自家照片看"
                layoutId="recipe-photo-pill"
                options={["全部", "有照片", "没照片"]}
                value={recipePhoto}
                onChange={(v) => setRecipePhoto(v as "全部" | "有照片" | "没照片")}
              />
            </div>
          )}
          {data.dishes.length > 0 && ((favoriteCount > 0 && notFavoriteCount > 0) || recipeFavorite !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">我有没有收藏</p>
              <PillGroup
                label="菜谱按我有没有收藏看"
                layoutId="recipe-favorite-pill"
                options={["全部", "我收藏的", "没收藏"]}
                value={recipeFavorite}
                onChange={(v) => setRecipeFavorite(v as "全部" | "我收藏的" | "没收藏")}
              />
            </div>
          )}
          {data.dishes.length > 0 && ((withMinutesCount > 0 && withoutMinutesCount > 0) || recipeMinutes !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">有没有写用时</p>
              <PillGroup
                label="菜谱按有没有写用时看"
                layoutId="recipe-minutes-pill"
                options={["全部", "有用时", "没写用时"]}
                value={recipeMinutes}
                onChange={(v) => setRecipeMinutes(v as "全部" | "有用时" | "没写用时")}
              />
            </div>
          )}
          {data.dishes.length > 0 && ((withSpiceCount > 0 && withoutSpiceCount > 0) || recipeSpice !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">有没有写辣度</p>
              <PillGroup
                label="菜谱按有没有写辣度看"
                layoutId="recipe-spice-pill"
                options={["全部", "有辣度", "没写辣度"]}
                value={recipeSpice}
                onChange={(v) => setRecipeSpice(v as "全部" | "有辣度" | "没写辣度")}
              />
            </div>
          )}
          {data.dishes.length > 0 && ((orderedCount > 0 && neverOrderedCount > 0) || recipeOrdered !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">有没有被点过</p>
              <PillGroup
                label="菜谱按有没有被点过看"
                layoutId="recipe-ordered-pill"
                options={["全部", "点过的", "还没被点过"]}
                value={recipeOrdered}
                onChange={(v) => setRecipeOrdered(v as "全部" | "点过的" | "还没被点过")}
              />
            </div>
          )}
          {data.dishes.length > 0 && ((oftenCount > 0 && seldomCount > 0) || recipeOften !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">点得常不常</p>
              <PillGroup
                label="菜谱按点得常不常看"
                layoutId="recipe-often-pill"
                options={["全部", "常点的", "不常点的"]}
                value={recipeOften}
                onChange={(v) => setRecipeOften(v as "全部" | "常点的" | "不常点的")}
              />
            </div>
          )}
          {data.dishes.length > 0 && ((recentCount > 0 && notRecentCount > 0) || recipeRecent !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">近 7 天吃没吃过</p>
              <PillGroup
                label="菜谱按近7天吃没吃过看"
                layoutId="recipe-recent-pill"
                options={["全部", "近7天吃过", "7天没吃过"]}
                value={recipeRecent}
                onChange={(v) => setRecipeRecent(v as "全部" | "近7天吃过" | "7天没吃过")}
              />
            </div>
          )}
          {data.dishes.length > 0 && ((quickCount > 0 && slowCount > 0) || recipeQuick !== "全部") && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">做起来快不快</p>
              <PillGroup
                label="菜谱按做起来快不快看"
                layoutId="recipe-quick-pill"
                options={["全部", "30分钟内", "超过30分钟"]}
                value={recipeQuick}
                onChange={(v) => setRecipeQuick(v as "全部" | "30分钟内" | "超过30分钟")}
              />
            </div>
          )}
          {data.dishes.length > 0 &&
            ((recipeCompleteCount > 0 && recipeIncompleteCount > 0) || recipeComplete !== "全部") && (
              <div>
                <p className="mb-1.5 text-sm font-bold text-dim">信息齐不齐</p>
                <PillGroup
                  label="菜谱按信息齐不齐看"
                  layoutId="recipe-complete-pill"
                  options={["全部", "信息齐了", "还缺信息"]}
                  value={recipeComplete}
                  onChange={(v) => setRecipeComplete(v as "全部" | "信息齐了" | "还缺信息")}
                />
              </div>
            )}
        </div>
      </Sheet>
    </div>
  );
}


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
  const dishIds = new Set(data.dishes.map((d) => d.id));
  const unlinked = (o: Order) => o.items.filter((i) => i.dishId == null || !dishIds.has(i.dishId));
  const collect = useMutation({
    mutationFn: (o: Order) => {
      const pairs = unlinked(o).map((i) => ({ itemId: i.id, dish: quickDish(i.dishName) }));
      const byName = new Map(pairs.map((x) => [x.dish.name, x.dish]));
      return api.addDishes({
        dishes: [...byName.values()].map((d) => ({
          name: d.name,
          category: d.category,
          ingredients: d.ingredients,
          steps: d.steps,
          minutes: d.minutes,
          spice: d.spice,
        })),
        ownerId: data.user.id,
        fromOrderItems: pairs.map((x) => ({ itemId: x.itemId, name: x.dish.name })),
      });
    },
    onSuccess: (r) =>
      setNotice(r.added.length > 0 ? `收了 ${r.added.length} 道进你的菜谱。` : "这些菜菜谱里已经有了。"),
    onError: fail,
    onSettled: invalidate,
  });
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyScope, setHistoryScope] = useState("全部");
  const [historyWho, setHistoryWho] = useState("全部");
  const [historyCook, setHistoryCook] = useState("全部");
  const [historyNote, setHistoryNote] = useState("全部");
  const [historyWhen, setHistoryWhen] = useState("全部");
  const [historySize, setHistorySize] = useState("全部");
  const [historyHands, setHistoryHands] = useState("全部");
  const [historyMeal, setHistoryMeal] = useState("全部");
  const [historyFilterOpen, setHistoryFilterOpen] = useState(false);
  const historyAdvancedCount = [
    historyWho,
    historyCook,
    historyNote,
    historyWhen,
    historySize,
    historyHands,
    historyMeal,
  ].filter((v) => v !== "全部").length;
  const clearHistoryAdvanced = () => {
    setHistoryWho("全部");
    setHistoryCook("全部");
    setHistoryNote("全部");
    setHistoryWhen("全部");
    setHistorySize("全部");
    setHistoryHands("全部");
    setHistoryMeal("全部");
  };

  const past = data.orders.filter((o) => o.status === "开饭了" || o.status === "已取消");
  const eaten = data.orders.filter((o) => o.status === "开饭了");
  const dishCount = new Map<string, number>();
  for (const o of eaten) for (const it of o.items) dishCount.set(it.dishName, (dishCount.get(it.dishName) ?? 0) + 1);
  const top = [...dishCount.entries()].sort((a, b) => b[1] - a[1])[0];
  const weekStart = dateStr(addDays(new Date(), -6));
  const weekEaten = eaten.filter((o) => o.mealDate >= weekStart);
  const weekDishCount = new Map<string, number>();
  const weekCookCount = new Map<string, number>();
  for (const o of weekEaten) {
    for (const it of o.items) {
      weekDishCount.set(it.dishName, (weekDishCount.get(it.dishName) ?? 0) + 1);
      const cook = it.cook || it.owner;
      if (cook) weekCookCount.set(cook, (weekCookCount.get(cook) ?? 0) + 1);
    }
  }
  const weekDishes = [...weekDishCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh"));
  const weekCooks = [...weekCookCount.entries()].sort((a, b) => b[1] - a[1]);
  const cookSummary = (o: Order) => {
    const counts = new Map<string, number>();
    for (const it of o.items) {
      const cook = it.cook || it.owner || "还没分人";
      counts.set(cook, (counts.get(cook) ?? 0) + it.qty);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => `${name}${count}道`).join("、");
  };

  const historyCookNames = [...new Set(past.flatMap((o) => o.items.map((i) => i.cook || i.owner)).filter(Boolean))];
  const hasHistoryUnassigned = past.some((o) => o.items.some((i) => !(i.cook || i.owner)));
  const historyHandsOf = (o: Order) => new Set(o.items.map((i) => i.cook || i.owner).filter(Boolean)).size;
  const shownPast = past.filter((o) => {
    if (historyScope !== "全部" && o.status !== historyScope) return false;
    if (historyWho !== "全部" && o.orderedBy !== historyWho) return false;
    if (historyCook === "还没分人" && !o.items.some((i) => !(i.cook || i.owner))) return false;
    if (historyCook !== "全部" && historyCook !== "还没分人" && !o.items.some((i) => (i.cook || i.owner) === historyCook)) return false;
    if (historyNote !== "全部" && ((o.note ?? "").trim() !== "" || o.items.some((i) => (i.note ?? "").trim() !== "")) !== (historyNote === "有备注")) return false;
    if (historyWhen !== "全部" && (o.mealDate >= weekStart) !== (historyWhen === "近7天")) return false;
    if (historySize !== "全部" && (o.items.length <= 1) !== (historySize === "就一道")) return false;
    if (historyHands !== "全部" && (historyHandsOf(o) <= 1) !== (historyHands === "一个人做")) return false;
    if (historyMeal !== "全部" && o.meal !== historyMeal) return false;
    const q = historyQuery.trim();
    return !q || [o.orderedBy, o.meal, o.note, ...o.items.flatMap((i) => [i.dishName, i.cook, i.owner, i.note])].some((x) => x?.includes(q));
  });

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

      {weekEaten.length > 0 && (
        <Reveal>
          <section aria-label="近7天吃过" className="mt-5 rounded-[24px] bg-card p-5 shadow-sm ring-1 ring-line">
            <h3 className="text-xl font-extrabold tracking-tight">近7天吃过</h3>
            <p className="mt-1 text-sm font-bold text-dim">
              {weekEaten.length}顿 · {weekDishes.length}道菜，排后面几天的菜先避开这些
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {weekDishes.map(([name, count]) => (
                <span key={name} className="rounded-full bg-soft px-3 py-1.5 text-base font-semibold">
                  {name}{count > 1 ? ` ×${count}` : ""}
                </span>
              ))}
            </div>
            {weekCooks.length > 0 && (
              <p className="mt-3 text-sm font-medium text-dim">
                这周下厨：{weekCooks.map(([name, count]) => `${name}${count}道`).join("、")}
              </p>
            )}
          </section>
        </Reveal>
      )}

      {past.length > 1 && (
        <div className="mt-5 flex items-center gap-2">
          <PillGroup
            label="看记录的范围"
            layoutId="history-scope-pill"
            options={["全部", "开饭了", "已取消"]}
            value={historyScope}
            onChange={setHistoryScope}
            className="flex-1 flex-nowrap"
          />
          <Btn
            variant={historyAdvancedCount > 0 ? "primary" : "outline"}
            ariaLabel={historyAdvancedCount > 0 ? `更多筛选，已选${historyAdvancedCount}项` : "更多筛选"}
            ariaExpanded={historyFilterOpen}
            onClick={() => setHistoryFilterOpen(true)}
            className="min-h-11 shrink-0 px-4 py-2.5 text-base"
          >
            筛选{historyAdvancedCount > 0 ? `·已选${historyAdvancedCount}项` : ""}
          </Btn>
        </div>
      )}
      {past.length <= 1 && historyAdvancedCount > 0 && (
        <div className="mt-5">
          <Btn
            variant="primary"
            ariaLabel={`更多筛选，已选${historyAdvancedCount}项`}
            ariaExpanded={historyFilterOpen}
            onClick={() => setHistoryFilterOpen(true)}
            className="min-h-11 shrink-0 px-4 py-2.5 text-base"
          >
            筛选·已选{historyAdvancedCount}项
          </Btn>
        </div>
      )}
      <Sheet
        open={historyFilterOpen}
        onClose={() => setHistoryFilterOpen(false)}
        title="筛选记录"
        footer={
          <div className="flex items-center gap-3">
            <Btn
              variant="soft"
              disabled={historyAdvancedCount === 0}
              onClick={clearHistoryAdvanced}
              className="min-h-12 flex-1 px-4 py-3 text-base"
            >
              清空筛选
            </Btn>
            <Btn onClick={() => setHistoryFilterOpen(false)} className="min-h-12 flex-[2] px-4 py-3 text-base">
              看 {shownPast.length} 顿
            </Btn>
          </div>
        }
      >
        <div className="space-y-4 pb-2">
          {[...new Set(past.map((o) => o.orderedBy).filter(Boolean))].length > 1 && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">谁点的</p>
              <PillGroup
                label="按谁点的看记录"
                layoutId="history-who-pill"
                options={["全部", ...[...new Set(past.map((o) => o.orderedBy).filter(Boolean))]]}
                value={historyWho}
                labelOf={(opt) => (opt === data.user.name ? "你" : opt)}
                onChange={setHistoryWho}
              />
            </div>
          )}
          {historyCookNames.length + (hasHistoryUnassigned ? 1 : 0) > 1 && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">谁做的</p>
              <PillGroup
                label="按谁做的看记录"
                layoutId="history-cook-pill"
                options={["全部", ...historyCookNames, ...(hasHistoryUnassigned ? ["还没分人"] : [])]}
                value={historyCook}
                labelOf={(opt) => (opt === data.user.name ? "你" : opt)}
                onChange={setHistoryCook}
              />
            </div>
          )}
          {past.some((o) => (o.note ?? "").trim() !== "" || o.items.some((i) => (i.note ?? "").trim() !== "")) &&
            past.some((o) => (o.note ?? "").trim() === "" && o.items.every((i) => (i.note ?? "").trim() === "")) && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">有没有备注</p>
              <PillGroup
                label="看记录的有没备注"
                layoutId="history-note-pill"
                options={["全部", "有备注", "没备注"]}
                value={historyNote}
                onChange={setHistoryNote}
              />
            </div>
          )}
          {past.some((o) => o.mealDate >= weekStart) && past.some((o) => o.mealDate < weekStart) && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">什么时候吃的</p>
              <PillGroup
                label="按什么时候吃的看记录"
                layoutId="history-when-pill"
                options={["全部", "近7天", "7天以前"]}
                value={historyWhen}
                onChange={setHistoryWhen}
              />
            </div>
          )}
          {past.some((o) => o.items.length <= 1) && past.some((o) => o.items.length > 1) && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">几道菜</p>
              <PillGroup
                label="看记录有几道菜"
                layoutId="history-size-pill"
                options={["全部", "就一道", "两道以上"]}
                value={historySize}
                onChange={setHistorySize}
              />
            </div>
          )}
          {past.some((o) => historyHandsOf(o) <= 1) && past.some((o) => historyHandsOf(o) > 1) && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">几个人做</p>
              <PillGroup
                label="看记录是几个人做"
                layoutId="history-hands-pill"
                options={["全部", "一个人做", "多人分担"]}
                value={historyHands}
                onChange={setHistoryHands}
              />
            </div>
          )}
          {[...new Set(past.map((o) => o.meal))].length > 1 && (
            <div>
              <p className="mb-1.5 text-sm font-bold text-dim">哪一餐</p>
              <PillGroup
                label="按哪一餐看记录"
                layoutId="history-meal-pill"
                options={["全部", ...MEALS.filter((m) => past.some((o) => o.meal === m))]}
                value={historyMeal}
                onChange={setHistoryMeal}
              />
            </div>
          )}
        </div>
      </Sheet>
      {past.length > 3 && (
        <input
          aria-label="搜吃过的记录"
          placeholder="搜菜名、备注、谁点的或谁做的"
          value={historyQuery}
          onChange={(e) => setHistoryQuery(e.target.value)}
          className={`${inputCls} mt-5 w-full`}
        />
      )}
      {shownPast.length === 0 && (
        <p className="mt-4 text-sm font-medium text-dim">
          {historyQuery.trim()
            ? `没找到和「${historyQuery.trim()}」有关的记录。`
            : historyMeal !== "全部"
              ? `没有${historyMeal}的${historyScope === "全部" ? "" : historyScope}记录。`
            : historyHands !== "全部"
              ? `没有${historyHands}的${historyScope === "全部" ? "" : historyScope}记录。`
            : historySize !== "全部"
              ? `没有${historySize}的${historyScope === "全部" ? "" : historyScope}记录。`
            : historyWhen !== "全部"
              ? `没有${historyWhen}的${historyScope === "全部" ? "" : historyScope}记录。`
              : historyNote !== "全部"
              ? `没有${historyNote}的${historyScope === "全部" ? "" : historyScope}记录。`
              : historyCook === "还没分人"
                ? `没有还没分人的${historyScope === "全部" ? "" : historyScope}记录，都有人做了。`
                : historyCook !== "全部"
                  ? `没有${historyCook === data.user.name ? "你" : historyCook}做的${historyScope === "全部" ? "" : historyScope}记录。`
                  : historyWho !== "全部"
                    ? `没有${historyWho === data.user.name ? "你" : historyWho}点的${historyScope === "全部" ? "" : historyScope}记录。`
                    : `还没有${historyScope}的记录。`}
          <button
            type="button"
            onClick={() => {
              setHistoryQuery("");
              setHistoryScope("全部");
              setHistoryWho("全部");
              setHistoryCook("全部");
              setHistoryNote("全部");
              setHistoryWhen("全部");
              setHistorySize("全部");
              setHistoryHands("全部");
              setHistoryMeal("全部");
            }}
            className="ml-2 min-h-11 cursor-pointer font-bold text-ink underline"
          >
            看全部{past.length}顿
          </button>
        </p>
      )}
      <div className="mt-5 space-y-4">
        {shownPast.map((o, oi) => (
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
              {o.status === "开饭了" && o.items.length > 0 && (
                <p className="mt-1 text-sm font-medium text-dim">谁做的：{cookSummary(o)}</p>
              )}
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
              <div className="mt-4 flex flex-wrap gap-2">
                <Btn onClick={() => reorder(o)} className="px-5 py-2.5 text-base">
                  再来一单
                </Btn>
                {o.status === "开饭了" && unlinked(o).length > 0 && (
                  <Btn
                    variant="outline"
                    disabled={collect.isPending}
                    onClick={() => collect.mutate(o)}
                    className="px-5 py-2.5 text-base"
                  >
                    收进菜谱
                  </Btn>
                )}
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

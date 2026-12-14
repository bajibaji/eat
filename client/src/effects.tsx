import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

function pageScroller(): Element | undefined {
  return document.querySelector("[data-generated-space-root]") ?? undefined;
}
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react";

function finePointer(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;
}

export function Magnet({
  children,
  padding = 60,
  magnetStrength = 3,
  className,
}: {
  children: ReactNode;
  padding?: number;
  magnetStrength?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const reduce = useReducedMotion();

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!ref.current || reduce || !finePointer()) return;
    const { left, top, width, height } = ref.current.getBoundingClientRect();
    const centerX = left + width / 2;
    const centerY = top + height / 2;
    const distX = Math.abs(centerX - e.clientX);
    const distY = Math.abs(centerY - e.clientY);
    if (distX < width / 2 + padding && distY < height / 2 + padding) {
      setActive(true);
      setPosition({
        x: (e.clientX - centerX) / magnetStrength,
        y: (e.clientY - centerY) / magnetStrength,
      });
    } else {
      setActive(false);
      setPosition({ x: 0, y: 0 });
    }
  };

  return (
    <div ref={ref} onMouseMove={handleMouseMove} onMouseLeave={() => { setActive(false); setPosition({ x: 0, y: 0 }); }} className={className}>
      <motion.div
        animate={{ x: position.x, y: position.y }}
        transition={{ type: "spring", stiffness: active ? 160 : 90, damping: active ? 14 : 12, mass: 0.4 }}
      >
        {children}
      </motion.div>
    </div>
  );
}

export function SplitText({
  text,
  className,
  charClassName,
  delay = 0,
}: {
  text: string;
  className?: string;
  charClassName?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || reduce) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        el.querySelectorAll("[data-split-char]"),
        { y: 28, autoAlpha: 0, rotateX: -55 },
        {
          y: 0,
          autoAlpha: 1,
          rotateX: 0,
          duration: 0.65,
          delay,
          stagger: 0.045,
          ease: "back.out(1.7)",
          clearProps: "transform,opacity,visibility",
        },
      );
    }, el);
    return () => ctx.revert();
  }, [text, delay, reduce]);

  return (
    <span ref={ref} className={className} aria-label={text} role="text">
      {text.split("").map((ch, i) => (
        <span
          key={i}
          data-split-char
          aria-hidden
          className={`inline-block will-change-transform ${charClassName ?? ""}`}
        >
          {ch === " " ? "\u00A0" : ch}
        </span>
      ))}
    </span>
  );
}

export function TiltedSpotlightCard({
  children,
  className,
  spotlightColor = "rgba(232, 68, 46, 0.16)",
  rotateAmplitude = 7,
}: {
  children: ReactNode;
  className?: string;
  spotlightColor?: string;
  rotateAmplitude?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rotateX = useSpring(useTransform(my, [-0.5, 0.5], [rotateAmplitude, -rotateAmplitude]), {
    stiffness: 220,
    damping: 18,
  });
  const rotateY = useSpring(useTransform(mx, [-0.5, 0.5], [-rotateAmplitude, rotateAmplitude]), {
    stiffness: 220,
    damping: 18,
  });
  const spotX = useMotionValue(-200);
  const spotY = useMotionValue(-200);
  const spotlight = useMotionTemplate`radial-gradient(240px circle at ${spotX}px ${spotY}px, ${spotlightColor}, transparent 70%)`;

  const handleMove = (e: React.MouseEvent) => {
    if (!ref.current || reduce || !finePointer()) return;
    const rect = ref.current.getBoundingClientRect();
    mx.set((e.clientX - rect.left) / rect.width - 0.5);
    my.set((e.clientY - rect.top) / rect.height - 0.5);
    spotX.set(e.clientX - rect.left);
    spotY.set(e.clientY - rect.top);
  };
  const handleLeave = () => {
    mx.set(0);
    my.set(0);
    spotX.set(-200);
    spotY.set(-200);
  };

  return (
    <div style={{ perspective: 900 }} className="h-full">
      <motion.div
        ref={ref}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
        className={`relative h-full overflow-hidden ${className ?? ""}`}
      >
        {children}
        <motion.div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: spotlight }} />
      </motion.div>
    </div>
  );
}

export function AuroraBackground({
  children,
  className,
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={`relative overflow-hidden ${className ?? ""}`} style={style}>
      <div className="absolute inset-0" aria-hidden>
        <div
          className="animate-aurora pointer-events-none absolute -inset-[10px] opacity-60 blur-[10px] will-change-transform [background-image:repeating-linear-gradient(100deg,rgba(255,255,255,0.22)_0%,rgba(255,255,255,0.22)_7%,transparent_10%,transparent_12%,rgba(255,255,255,0.22)_16%),repeating-linear-gradient(100deg,#8b5cf6_10%,#c4b5fd_15%,#6c2bd9_20%,#a3e635_25%,#8b5cf6_30%)] [background-size:300%,200%] [mask-image:radial-gradient(ellipse_at_100%_0%,black_10%,transparent_70%)]"
        />
      </div>
      <div className="relative">{children}</div>
    </div>
  );
}

export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const delayRef = useRef(delay);

  useEffect(() => {
    const el = ref.current;
    if (!el || reduce) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { y: 30, scale: 0.985 },
        {
          y: 0,
          scale: 1,
          duration: 0.72,
          delay: delayRef.current,
          ease: "power3.out",
          clearProps: "transform",
          scrollTrigger: {
            trigger: el,
            scroller: pageScroller(),
            start: "top 94%",
            once: true,
          },
        },
      );
    }, el);
    return () => ctx.revert();
  }, [reduce]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

export function ParallaxLayer({
  children,
  className,
  fromY = -16,
  toY = 44,
}: {
  children: ReactNode;
  className?: string;
  fromY?: number;
  toY?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || reduce) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { y: fromY, rotate: -4 },
        {
          y: toY,
          rotate: 5,
          ease: "none",
          scrollTrigger: {
            trigger: el,
            scroller: pageScroller(),
            start: "top top",
            end: "+=460",
            scrub: 0.6,
          },
        },
      );
    }, el);
    return () => ctx.revert();
  }, [fromY, toY, reduce]);

  return (
    <div ref={ref} aria-hidden className={`pointer-events-none will-change-transform ${className ?? ""}`}>
      {children}
    </div>
  );
}

import React, { useRef, useState } from "react";
import { m, useMotionValue, useSpring } from "motion/react";
import { ArrowRight, Loader2, Upload } from "lucide-react";

import { DURATIONS, SPRINGS } from "../../motion/motion";
import { useMotionSettings } from "../../motion/MotionProvider";

export type MotionButtonSkin =
  | "pill-primary"
  | "pill-secondary"
  | "solid-accent"
  | "app-primary"
  | "app-secondary"
  | "app-ghost"
  | "danger";

export interface MotionButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: MotionButtonSkin;
  hover?: "lift" | "sheen" | "magnetic" | "none";
  fill?: "none" | "ltr" | "center";
  icon?: "none" | "upload" | "arrow" | "spinner";
  ripple?: boolean;
  loading?: boolean;
  size?: "sm" | "md" | "lg";
  reducedMotion?: boolean;
  duration?: number;
}

interface RippleWave {
  id: number;
  x: number;
  y: number;
  size: number;
}

const SIZE_CLS: Record<NonNullable<MotionButtonProps["size"]>, string> = {
  sm: "h-9 px-3.5 text-xs gap-1.5",
  md: "h-11 px-5 text-sm gap-2",
  lg: "h-12 px-6 text-xs gap-2.5",
};

const SKIN_CLS: Record<MotionButtonSkin, string> = {
  "pill-primary":
    "glass-card relative text-ink font-medium uppercase tracking-[0.08em] rounded-pill hover:border-line-strong",
  "pill-secondary":
    "bg-surface-1/80 border border-line text-ink font-medium uppercase tracking-[0.08em] rounded-pill hover:border-line-strong",
  "solid-accent":
    "bg-accent text-accent-ink font-semibold rounded-pill border border-transparent hover:brightness-105",
  "app-primary":
    "bg-accent text-accent-ink font-medium rounded-pill border border-transparent hover:brightness-105",
  "app-secondary":
    "bg-surface-1 text-ink font-medium rounded-pill border border-line hover:border-line-strong hover:bg-surface-2",
  "app-ghost":
    "bg-transparent text-ink-muted hover:text-ink hover:bg-surface-2/80 rounded-pill border border-transparent",
  danger:
    "bg-danger/15 text-danger font-medium rounded-pill border border-danger/35 hover:bg-danger/25",
};

export function MotionButton({
  variant = "app-primary",
  hover = "lift",
  fill = "none",
  icon = "none",
  ripple = false,
  loading = false,
  size = "md",
  reducedMotion: reducedOverride,
  duration = DURATIONS.normal,
  className = "",
  disabled,
  children,
  onClick,
  onMouseMove,
  onMouseLeave,
  ...rest
}: MotionButtonProps) {
  const { reducedMotion: globalReduced } = useMotionSettings();
  const reduced = reducedOverride ?? globalReduced;
  const isDisabled = Boolean(disabled || loading);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [ripples, setRipples] = useState<RippleWave[]>([]);
  const [hovered, setHovered] = useState(false);

  // Magnetic pull <= 6px, only intended for landing hero primary CTA.
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const magX = useSpring(rawX, { stiffness: 280, damping: 24 });
  const magY = useSpring(rawY, { stiffness: 280, damping: 24 });

  const canHoverFx = !reduced && !isDisabled && hover !== "none";
  const allowRipple = ripple && !reduced && !isDisabled && variant !== "danger";

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    onMouseMove?.(e);
    if (hover !== "magnetic" || reduced || isDisabled || !btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    const dx = ((e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)) * 6;
    const dy = ((e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)) * 6;
    rawX.set(Math.max(-6, Math.min(6, dx)));
    rawY.set(Math.max(-6, Math.min(6, dy)));
  };

  const handleMouseLeave = (e: React.MouseEvent<HTMLButtonElement>) => {
    setHovered(false);
    rawX.set(0);
    rawY.set(0);
    onMouseLeave?.(e);
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (isDisabled) return;
    if (allowRipple && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      const waveSize = Math.max(rect.width, rect.height) * 2;
      const wave: RippleWave = {
        id: Date.now() + Math.random(),
        x: e.clientX - rect.left - waveSize / 2,
        y: e.clientY - rect.top - waveSize / 2,
        size: waveSize,
      };
      setRipples((prev) => [...prev.slice(-3), wave]);
    }
    onClick?.(e);
  };

  const activeIcon = loading ? "spinner" : icon;

  return (
    <m.button
      ref={btnRef}
      type={rest.type ?? "button"}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      onMouseEnter={() => setHovered(true)}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
      style={hover === "magnetic" && !reduced ? { x: magX, y: magY } : undefined}
      whileHover={canHoverFx && hover === "lift" ? { y: -1.5 } : undefined}
      whileTap={!reduced && !isDisabled ? { scale: 0.98 } : undefined}
      transition={SPRINGS.press}
      className={[
        "relative inline-flex items-center justify-center overflow-hidden select-none whitespace-nowrap transition-colors",
        "min-h-[36px] disabled:opacity-50 disabled:cursor-not-allowed",
        SIZE_CLS[size],
        SKIN_CLS[variant],
        className,
      ].join(" ")}
      {...(rest as Record<string, unknown>)}
    >
      {/* Optional fill wipe */}
      {fill !== "none" && !reduced && !isDisabled && (
        <span
          aria-hidden="true"
          className={[
            "pointer-events-none absolute inset-0 bg-accent/15 transition-transform",
            fill === "ltr" ? "origin-left" : "origin-center",
            hovered ? "scale-x-100" : "scale-x-0",
          ].join(" ")}
          style={{ transitionDuration: `${Math.round(duration * 1000)}ms` }}
        />
      )}

      {/* Sheen highlight sweep */}
      {hover === "sheen" && !reduced && !isDisabled && (
        <span
          aria-hidden="true"
          className={[
            "pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 skew-x-[-20deg] bg-gradient-to-r from-transparent via-white/15 to-transparent transition-transform duration-500",
            hovered ? "translate-x-[420%]" : "-translate-x-full",
          ].join(" ")}
        />
      )}

      {/* Pointer ripple */}
      {ripples.map((w) => (
        <m.span
          key={w.id}
          aria-hidden="true"
          initial={{ scale: 0, opacity: 0.35 }}
          animate={{ scale: 1, opacity: 0 }}
          transition={{ duration: 0.45, ease: "easeOut" }}
          onAnimationComplete={() => setRipples((prev) => prev.filter((item) => item.id !== w.id))}
          className="pointer-events-none absolute rounded-full bg-white/25"
          style={{ left: w.x, top: w.y, width: w.size, height: w.size }}
        />
      ))}

      <span className="relative z-10 inline-flex items-center gap-2">
        {children}
        {activeIcon !== "none" && (
          <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
            {activeIcon === "spinner" && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            )}
            {activeIcon === "arrow" && (
              <ArrowRight
                className={[
                  "h-3.5 w-3.5 transition-transform duration-150",
                  hovered && !reduced ? "translate-x-0.5" : "",
                ].join(" ")}
                aria-hidden="true"
              />
            )}
            {activeIcon === "upload" && (
              <Upload
                className={[
                  "h-3.5 w-3.5 transition-transform duration-150",
                  hovered && !reduced ? "-translate-y-0.5" : "",
                ].join(" ")}
                aria-hidden="true"
              />
            )}
          </span>
        )}
      </span>

      {/* Signature Obsidian Glass orange glow line under pill-primary */}
      {variant === "pill-primary" && (
        <span
          aria-hidden="true"
          className={[
            "pointer-events-none absolute bottom-0 left-1/2 h-[2px] -translate-x-1/2 rounded-full transition-all duration-200",
            "bg-gradient-to-r from-transparent via-accent to-transparent",
            hovered && !reduced
              ? "w-[68%] shadow-[0_0_14px_var(--accent-glow)]"
              : "w-[40%] shadow-[0_0_8px_var(--accent-glow)]",
          ].join(" ")}
        />
      )}
    </m.button>
  );
}

export function MotionGroup({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { reducedMotion } = useMotionSettings();
  if (reducedMotion) {
    return <div className={className}>{children}</div>;
  }
  return (
    <m.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: DURATIONS.normal }}
      className={className}
    >
      {children}
    </m.div>
  );
}

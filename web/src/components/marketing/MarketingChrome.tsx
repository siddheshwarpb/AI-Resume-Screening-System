import React, { useState } from "react";
import { Menu, Pause, Play, X } from "lucide-react";
import { Link } from "react-router-dom";

import { PRODUCT_NAME } from "../../config";
import { useMotionSettings } from "../../motion/MotionProvider";
import { MotionButton } from "../ui/MotionButton";

export function EyebrowPill({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-pill border border-accent/35 bg-accent/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.12em] text-accent">
      <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
}

export function FloatingNav() {
  const { animationsPaused, toggleAnimationsPaused } = useMotionSettings();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { href: "/#how-it-works", label: "How it works" },
    { href: "/#explainability", label: "Explainability" },
    { to: "/responsible-ai", label: "Responsible AI" },
    { to: "/docs", label: "API docs" },
  ];

  return (
    <header className="sticky top-4 z-40 mx-auto max-w-[1200px] px-4">
      <div className="glass-blur flex h-14 items-center justify-between gap-4 rounded-pill px-4 sm:px-6">
        <Link
          to="/"
          className="font-display text-sm font-semibold tracking-tight text-ink whitespace-nowrap"
        >
          {PRODUCT_NAME}
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-4 whitespace-nowrap lg:flex lg:gap-6"
        >
          {navLinks.map((item) =>
            item.to ? (
              <Link
                key={item.label}
                to={item.to}
                className="text-xs font-medium text-ink-muted transition-colors hover:text-ink"
              >
                {item.label}
              </Link>
            ) : (
              <a
                key={item.label}
                href={item.href}
                className="text-xs font-medium text-ink-muted transition-colors hover:text-ink"
              >
                {item.label}
              </a>
            ),
          )}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleAnimationsPaused}
            aria-pressed={animationsPaused}
            aria-label={animationsPaused ? "Resume animations" : "Pause animations"}
            title={animationsPaused ? "Resume animations" : "Pause animations"}
            className="hidden h-9 items-center gap-1.5 rounded-pill border border-line bg-surface-1/70 px-3 text-[11px] font-medium text-ink-muted hover:border-line-strong hover:text-ink sm:inline-flex"
          >
            {animationsPaused ? (
              <>
                <Play className="h-3 w-3" aria-hidden="true" />
                <span>Paused</span>
              </>
            ) : (
              <>
                <Pause className="h-3 w-3" aria-hidden="true" />
                <span>Motion</span>
              </>
            )}
          </button>

          <Link to="/app" className="hidden sm:inline-block">
            <MotionButton variant="pill-primary" size="sm" icon="arrow">
              Open workspace
            </MotionButton>
          </Link>

          <button
            type="button"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((o) => !o)}
            className="flex h-9 w-9 items-center justify-center rounded-pill border border-line text-ink lg:hidden"
          >
            {mobileOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="mt-2 rounded-panel border border-line bg-surface-1 p-4 space-y-3 lg:hidden">
          <nav className="flex flex-col gap-2">
            {navLinks.map((item) =>
              item.to ? (
                <Link
                  key={item.label}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-control px-3 py-2 text-sm text-ink hover:bg-surface-2"
                >
                  {item.label}
                </Link>
              ) : (
                <a
                  key={item.label}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-control px-3 py-2 text-sm text-ink hover:bg-surface-2"
                >
                  {item.label}
                </a>
              ),
            )}
          </nav>
          <div className="flex items-center justify-between border-t border-line pt-3">
            <button
              type="button"
              onClick={toggleAnimationsPaused}
              className="text-xs text-ink-muted hover:text-ink"
            >
              {animationsPaused ? "Resume animations" : "Pause animations"}
            </button>
            <Link to="/app" onClick={() => setMobileOpen(false)}>
              <MotionButton variant="solid-accent" size="sm" icon="arrow">
                Open workspace
              </MotionButton>
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

const CAPABILITIES = [
  "PDF + OCR fallback",
  "DOCX paragraphs & tables",
  "ZIP bomb & traversal guard",
  "Prompt-injection stripping",
  "PII redaction",
  "Blind Screening by default",
  "Skills + Semantic + Lexical",
  "Experience overlap union",
  "Formula-safe CSV export",
];

export function CapMarquee() {
  const { animationsPaused } = useMotionSettings();

  return (
    <div
      className={`rs-marquee-wrap max-w-full overflow-hidden border-y border-line bg-surface-1/50 py-3.5 ${
        animationsPaused ? "rs-paused" : ""
      }`}
      aria-label="Verified pipeline capabilities"
    >
      <div className="rs-marquee-track items-center gap-8 text-xs font-medium tracking-wide text-ink-muted">
        {[...CAPABILITIES, ...CAPABILITIES].map((cap, i) => (
          <span key={`${cap}-${i}`} className="inline-flex items-center gap-3 whitespace-nowrap">
            <span className="h-1 w-1 rounded-full bg-accent/70" aria-hidden="true" />
            <span>{cap}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function ProductWindow({
  title,
  badge = "Sample data",
  children,
  className = "",
}: {
  title: string;
  badge?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`glass-card overflow-hidden rounded-window border border-line-strong shadow-2xl ${className}`}
    >
      <div className="flex items-center justify-between gap-3 border-b border-line bg-surface-2/80 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
            <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
            <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
          </span>
          <span className="ml-2 text-xs font-medium text-ink-muted truncate">{title}</span>
        </div>
        <span className="rounded-pill border border-line-strong bg-surface-1 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
          {badge}
        </span>
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </div>
  );
}

export function BentoCard({
  icon,
  title,
  description,
  visual,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  visual?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="glass-card min-w-0 flex flex-col justify-between rounded-bento p-6 sm:p-8 space-y-6">
      {visual && <div className="rounded-panel border border-line bg-canvas/80 p-4">{visual}</div>}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-control border border-line bg-surface-2 text-accent">
            {icon}
          </span>
          <h3 className="font-display text-lg font-semibold text-ink">{title}</h3>
        </div>
        <p className="text-sm leading-relaxed text-ink-muted">{description}</p>
        {children}
      </div>
    </div>
  );
}

export function GlassStatTile({
  value,
  label,
  detail,
}: {
  value: string;
  label: string;
  detail: string;
}) {
  return (
    <div className="glass-card rounded-tile p-5 space-y-1.5">
      <p className="font-display text-3xl font-semibold tracking-tight tabular-nums text-ink">
        {value}
      </p>
      <p className="text-xs font-medium text-ink">{label}</p>
      <p className="text-[11px] text-ink-muted">{detail}</p>
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface-1/60 py-10 text-xs text-ink-muted">
      <div className="mx-auto max-w-[1200px] px-4 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="font-display text-sm font-semibold text-ink">{PRODUCT_NAME}</span>
            <p>Decision support: a person makes every hiring decision.</p>
          </div>

          <nav aria-label="Footer links" className="flex flex-wrap items-center gap-5">
            <Link to="/responsible-ai" className="hover:text-ink">
              Responsible AI
            </Link>
            <Link to="/docs" className="hover:text-ink">
              API docs
            </Link>
            <Link to="/privacy" className="hover:text-ink">
              Privacy (Draft)
            </Link>
            <Link to="/terms" className="hover:text-ink">
              Terms (Draft)
            </Link>
          </nav>
        </div>

        <p className="border-t border-line pt-4 text-[11px] text-ink-faint">
          Privacy and Terms pages are drafts awaiting legal review before production launch. No
          automated rejections are performed by this system.
        </p>
      </div>
    </footer>
  );
}

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AnimatePresence, m } from "motion/react";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";

import { SPRINGS } from "../../motion/motion";

// ---------------------------------------------------------------- Toast
export interface ToastItem {
  id: number;
  kind: "info" | "success" | "error";
  message: string;
}

const ToastCtx = createContext<{ pushToast: (msg: string, kind?: ToastItem["kind"]) => void }>({
  pushToast: () => {},
});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((message: string, kind: ToastItem["kind"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  return (
    <ToastCtx.Provider value={{ pushToast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      >
        <AnimatePresence>
          {toasts.map((t) => (
            <m.div
              key={t.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={SPRINGS.press}
              className="glass-blur pointer-events-auto flex items-start gap-2.5 rounded-panel px-4 py-3 text-sm text-ink shadow-lg"
            >
              {t.kind === "success" && (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-tier-strong"
                  aria-hidden="true"
                />
              )}
              {t.kind === "error" && (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
              )}
              {t.kind === "info" && (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              )}
              <span className="flex-1">{t.message}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                className="rounded p-0.5 text-ink-muted hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </m.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  return useContext(ToastCtx);
}

// ---------------------------------------------------------------- Focus-trapped Overlay hook
function useOverlayTrap(
  open: boolean,
  onClose: () => void,
  containerRef: React.RefObject<HTMLDivElement | null>,
) {
  const prevFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    prevFocus.current = document.activeElement as HTMLElement | null;
    const el = containerRef.current;
    if (el) {
      const focusables = el.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      (focusables[0] ?? el).focus();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab" && el) {
        const focusables = Array.from(
          el.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusables.length === 0) return;
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      prevFocus.current?.focus();
    };
  }, [open, onClose, containerRef]);
}

// ---------------------------------------------------------------- Dialog
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useOverlayTrap(open, onClose, ref);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/70"
            aria-hidden="true"
          />
          <m.div
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-labelledby="rs-dialog-title"
            aria-describedby={description ? "rs-dialog-desc" : undefined}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.98, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 6 }}
            transition={SPRINGS.drawer}
            className="glass-blur relative z-10 w-full max-w-md rounded-panel p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="rs-dialog-title" className="font-display text-lg font-medium text-ink">
                  {title}
                </h2>
                {description && (
                  <p id="rs-dialog-desc" className="mt-1.5 text-sm text-ink-muted">
                    {description}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-pill text-ink-muted hover:bg-surface-2 hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-5">{children}</div>
          </m.div>
        </div>
      )}
    </AnimatePresence>
  );
}

// ---------------------------------------------------------------- Drawer
export function Drawer({
  open,
  onClose,
  title,
  side = "right",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  side?: "left" | "right";
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useOverlayTrap(open, onClose, ref);

  const initialX = side === "right" ? 32 : -32;

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex">
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/65"
            aria-hidden="true"
          />
          <m.div
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            tabIndex={-1}
            initial={{ opacity: 0, x: initialX }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: initialX }}
            transition={SPRINGS.drawer}
            className={[
              "glass-blur relative z-10 flex h-full w-full flex-col overflow-y-auto p-6 shadow-2xl",
              side === "right"
                ? "ml-auto max-w-2xl border-l border-line"
                : "mr-auto max-w-sm border-r border-line",
            ].join(" ")}
          >
            <div className="flex items-center justify-between gap-4 border-b border-line pb-4">
              <h2 className="font-display text-xl font-medium text-ink">{title}</h2>
              <button
                type="button"
                aria-label="Close panel"
                onClick={onClose}
                className="flex h-10 w-10 items-center justify-center rounded-pill border border-line text-ink-muted hover:border-line-strong hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-5 flex-1">{children}</div>
          </m.div>
        </div>
      )}
    </AnimatePresence>
  );
}

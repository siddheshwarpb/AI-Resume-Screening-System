import React, { useId, useState } from "react";
import { AlertCircle, CheckCircle2, HelpCircle, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";

import { ApiError } from "../../api/errors";
import { MotionButton } from "./MotionButton";

export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-control bg-surface-2 ${className}`}
      aria-hidden="true"
    />
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-panel border border-line bg-surface-1 px-6 py-12 text-center">
      {icon && (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface-2 text-ink-muted">
          {icon}
        </div>
      )}
      <h2 className="font-display text-lg font-semibold text-ink">{title}</h2>
      <p className="mt-1.5 max-w-md text-sm text-ink-muted">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export interface TabItem {
  id: string;
  label: string;
  badge?: string | number;
}

export function Tabs({
  items,
  activeId,
  onChange,
  ariaLabel = "Workspace sections",
}: {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
}) {
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = items.findIndex((i) => i.id === activeId);
    if (idx < 0) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      onChange(items[(idx + 1) % items.length]!.id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onChange(items[(idx - 1 + items.length) % items.length]!.id);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-pill border border-line bg-surface-1 p-1"
    >
      {items.map((item) => {
        const selected = item.id === activeId;
        return (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.id)}
            className={`inline-flex items-center gap-1.5 rounded-pill px-3.5 py-1.5 text-xs font-medium transition-colors ${
              selected
                ? "bg-surface-2 text-ink border border-line-strong"
                : "text-ink-muted hover:text-ink border border-transparent"
            }`}
          >
            <span>{item.label}</span>
            {item.badge !== undefined && (
              <span className="rounded-pill bg-canvas px-1.5 py-0.5 text-[11px] tabular-nums text-ink-muted">
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function HealthDot({
  status,
  label,
}: {
  status: "ok" | "checking" | "error";
  label?: string;
}) {
  const color =
    status === "ok"
      ? "bg-tier-strong"
      : status === "checking"
        ? "bg-tier-potential"
        : "bg-danger";
  const text =
    label ?? (status === "ok" ? "API online" : status === "checking" ? "Checking API" : "API offline");
  return (
    <span className="inline-flex items-center gap-2 text-xs text-ink-muted" title={text}>
      <span className={`h-2 w-2 rounded-full ${color}`} aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}

export function ErrorBanner({
  error,
  onRetry,
  className = "",
}: {
  error: unknown;
  onRetry?: () => void;
  className?: string;
}) {
  const apiErr = error instanceof ApiError ? error : null;
  const msg = apiErr
    ? apiErr.message
    : error instanceof Error
      ? error.message
      : "An unexpected error occurred.";

  return (
    <div
      role="alert"
      className={`rounded-panel border border-danger/35 bg-danger/10 px-4 py-3 text-sm text-ink ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
          <div>
            <p className="font-medium text-ink">{msg}</p>
            {apiErr?.fieldErrors && apiErr.fieldErrors.length > 1 && (
              <ul className="mt-1 list-disc pl-4 text-xs text-ink-muted">
                {apiErr.fieldErrors.map((fe) => (
                  <li key={fe}>{fe}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {apiErr?.actionTo && apiErr.actionLabel && (
            <Link
              to={apiErr.actionTo}
              className="rounded-pill border border-line-strong bg-surface-1 px-3 py-1 text-xs font-medium text-ink hover:bg-surface-2"
            >
              {apiErr.actionLabel}
            </Link>
          )}
          {onRetry && (
            <MotionButton variant="app-secondary" size="sm" onClick={onRetry} hover="none">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </MotionButton>
          )}
        </div>
      </div>
    </div>
  );
}

export function Tooltip({
  content,
  children,
  label = "More information",
}: {
  content: React.ReactNode;
  children?: React.ReactNode;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const tipId = useId();

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={children ? undefined : label}
        aria-describedby={open ? tipId : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1 rounded-pill text-ink-muted hover:text-ink"
      >
        {children ?? <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />}
      </button>
      {open && (
        <span
          id={tipId}
          role="tooltip"
          className="absolute bottom-full left-1/2 z-50 mb-2 w-64 -translate-x-1/2 rounded-control border border-line-strong bg-surface-2 px-3 py-2 text-xs text-ink shadow-xl"
        >
          {content}
        </span>
      )}
    </span>
  );
}

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, id, className = "", ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const descId = error || hint ? `${inputId}-desc` : undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={inputId} className="block text-xs font-medium text-ink">
        {label}
      </label>
      <input
        ref={ref}
        id={inputId}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={descId}
        className={`w-full rounded-control border bg-surface-1 px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none ${
          error ? "border-danger" : "border-line"
        } ${className}`}
        {...rest}
      />
      {(error || hint) && (
        <p id={descId} className={`text-xs ${error ? "text-danger" : "text-ink-muted"}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
});

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  error?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, error, id, className = "", children, ...rest },
  ref,
) {
  const autoId = useId();
  const selectId = id ?? autoId;
  const errId = error ? `${selectId}-err` : undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={selectId} className="block text-xs font-medium text-ink">
        {label}
      </label>
      <select
        ref={ref}
        id={selectId}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={errId}
        className={`w-full rounded-control border bg-surface-1 px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none ${
          error ? "border-danger" : "border-line"
        } ${className}`}
        {...rest}
      >
        {children}
      </select>
      {error && (
        <p id={errId} className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
});

export function Slider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = "%",
  colorVar,
  disabled = false,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  colorVar?: string;
  disabled?: boolean;
  onChange: (next: number) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <label htmlFor={id} className="inline-flex items-center gap-2 font-medium text-ink">
          {colorVar && (
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: colorVar }}
              aria-hidden="true"
            />
          )}
          <span>{label}</span>
        </label>
        <span className="tabular-nums font-medium text-ink-muted">
          {value}
          {unit}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-2 w-full cursor-pointer appearance-none rounded-full bg-surface-2 accent-accent disabled:cursor-not-allowed disabled:opacity-50"
      />
    </div>
  );
}

export function SuccessBanner({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="inline-flex items-center gap-2 rounded-control border border-tier-strong/35 bg-tier-strong/10 px-3 py-2 text-xs text-tier-strong"
    >
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

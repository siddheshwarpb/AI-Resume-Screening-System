import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Circle,
  Minus,
  PauseCircle,
  Sparkles,
  XCircle,
} from "lucide-react";

import { CandidateStatus, FIT_TIERS } from "../../config";

export function TierBadge({ tier }: { tier: string }) {
  if (tier === FIT_TIERS.STRONG) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-pill border border-tier-strong/35 bg-tier-strong/10 px-2.5 py-0.5 text-xs font-medium text-tier-strong whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{tier}</span>
      </span>
    );
  }
  if (tier === FIT_TIERS.POTENTIAL) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-pill border border-tier-potential/35 bg-tier-potential/10 px-2.5 py-0.5 text-xs font-medium text-tier-potential whitespace-nowrap">
        <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{tier}</span>
      </span>
    );
  }
  if (tier === FIT_TIERS.REVIEW) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-pill border border-tier-review/40 bg-tier-review/12 px-2.5 py-0.5 text-xs font-medium text-tier-review whitespace-nowrap">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{tier}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-pill border border-tier-low/35 bg-tier-low/10 px-2.5 py-0.5 text-xs font-medium text-tier-low whitespace-nowrap">
      <Minus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{tier}</span>
    </span>
  );
}

export function StatusBadge({ status }: { status: CandidateStatus | string }) {
  if (status === "Shortlisted") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-pill border border-tier-strong/35 bg-tier-strong/10 px-2.5 py-0.5 text-xs font-medium text-tier-strong">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        <span>Shortlisted</span>
      </span>
    );
  }
  if (status === "Hold") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-pill border border-tier-potential/35 bg-tier-potential/10 px-2.5 py-0.5 text-xs font-medium text-tier-potential">
        <PauseCircle className="h-3 w-3" aria-hidden="true" />
        <span>Hold</span>
      </span>
    );
  }
  if (status === "Rejected") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-pill border border-danger/40 bg-danger/10 px-2.5 py-0.5 text-xs font-medium text-danger">
        <XCircle className="h-3 w-3" aria-hidden="true" />
        <span>Rejected</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-pill border border-line bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-ink-muted">
      <Circle className="h-3 w-3" aria-hidden="true" />
      <span>{status || "New"}</span>
    </span>
  );
}

export function RankDeltaChip({ delta }: { delta: number | undefined }) {
  if (delta === undefined) return null;
  if (delta > 0) {
    return (
      <span
        className="inline-flex items-center gap-0.5 rounded-pill bg-tier-strong/15 px-1.5 py-0.5 text-[11px] font-medium text-tier-strong tabular-nums"
        aria-label={`Moved up ${delta} ${delta === 1 ? "rank" : "ranks"}`}
      >
        <ArrowUp className="h-3 w-3" aria-hidden="true" />
        {delta}
      </span>
    );
  }
  if (delta < 0) {
    const abs = Math.abs(delta);
    return (
      <span
        className="inline-flex items-center gap-0.5 rounded-pill bg-danger/15 px-1.5 py-0.5 text-[11px] font-medium text-danger tabular-nums"
        aria-label={`Moved down ${abs} ${abs === 1 ? "rank" : "ranks"}`}
      >
        <ArrowDown className="h-3 w-3" aria-hidden="true" />
        {abs}
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center rounded-pill bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-ink-faint tabular-nums"
      aria-label="Rank unchanged"
    >
      —
    </span>
  );
}

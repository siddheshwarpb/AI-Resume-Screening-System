import { useState } from "react";
import { AlertCircle } from "lucide-react";

import type { EvidenceSnippet, MatchBreakdown, ScoringWeights } from "../../api/client";
import { DEFAULT_WEIGHTS } from "../../config";
import { computeContributions, type SignalContribution } from "../../utils/scoring";

function highlightQuote(quote: string, term: string): React.ReactNode {
  const cleanTerm = term.trim();
  if (!cleanTerm) return quote;
  const escaped = cleanTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(${escaped})`, "ig");
  const parts = quote.split(re);
  if (parts.length === 1) return quote;
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded-[4px] bg-highlight px-1 py-0.5 font-medium text-ink">
        {part}
      </mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    ),
  );
}

import React from "react";

export function EvidenceStrip({
  breakdown,
  weights = DEFAULT_WEIGHTS,
  evidence = [],
  compact = true,
  showQuote = true,
  emptyRequirements = [],
  className = "",
}: {
  breakdown: MatchBreakdown;
  weights?: ScoringWeights;
  evidence?: EvidenceSnippet[];
  compact?: boolean;
  showQuote?: boolean;
  emptyRequirements?: string[];
  className?: string;
}) {
  const contributions = computeContributions(weights, breakdown);
  const [activeSeg, setActiveSeg] = useState<SignalContribution | null>(null);
  const topQuote = evidence.find((e) => e.quote.trim().length > 0);
  const missingReqForFallback =
    !topQuote &&
    (emptyRequirements[0] ?? breakdown.matched_skills?.[0] ?? breakdown.missing_skills?.[0]);

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="relative">
        <div
          className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-2 p-0"
          role="group"
          aria-label="Score contribution breakdown across five signals"
        >
          {contributions.map((seg, idx) => {
            if (seg.points <= 0) return null;
            return (
              <button
                key={seg.key}
                type="button"
                onMouseEnter={() => setActiveSeg(seg)}
                onMouseLeave={() => setActiveSeg((curr) => (curr?.key === seg.key ? null : curr))}
                onFocus={() => setActiveSeg(seg)}
                onBlur={() => setActiveSeg((curr) => (curr?.key === seg.key ? null : curr))}
                style={{
                  width: `${Math.max(2, seg.points)}%`,
                  backgroundColor: seg.colorVar,
                  marginRight: idx < contributions.length - 1 ? "1px" : undefined,
                }}
                className="h-full transition-opacity hover:opacity-90 focus:outline-none focus:ring-1 focus:ring-ink"
                aria-label={`${seg.label}: sub-score ${Math.round(seg.subScore ?? 0)} of 100, weight ${Math.round(seg.effectiveWeight * 100)}%, contribution ${seg.points.toFixed(1)} points`}
              />
            );
          })}
        </div>

        {activeSeg && (
          <div
            role="status"
            className="mt-1.5 inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-control border border-line-strong bg-surface-2 px-2.5 py-1 text-[11px] text-ink"
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span
                className="h-2 w-2 rounded-sm"
                style={{ backgroundColor: activeSeg.colorVar }}
                aria-hidden="true"
              />
              {activeSeg.label}
            </span>
            <span className="tabular-nums text-ink-muted">
              Sub-score {Math.round(activeSeg.subScore ?? 0)}/100
            </span>
            <span className="tabular-nums text-ink-muted">
              Weight {Math.round(activeSeg.effectiveWeight * 100)}%
            </span>
            <span className="tabular-nums font-medium text-ink">
              +{activeSeg.points.toFixed(1)} pts
            </span>
          </div>
        )}
      </div>

      {!compact && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
          {contributions.map((seg) => (
            <span key={seg.key} className="inline-flex items-center gap-1.5 tabular-nums">
              <span
                className="h-2 w-2 rounded-sm"
                style={{ backgroundColor: seg.colorVar }}
                aria-hidden="true"
              />
              <span>{seg.label}</span>
              <span className="text-ink">
                {seg.subScore === null ? "n/a" : `+${seg.points.toFixed(1)}`}
              </span>
            </span>
          ))}
        </div>
      )}

      {!breakdown.semantic_available && (
        <p className="inline-flex items-center gap-1.5 text-[11px] text-tier-potential">
          <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>
            Semantic similarity was unavailable for this run; remaining weights scaled to 100%.
          </span>
        </p>
      )}

      {showQuote && (topQuote || missingReqForFallback) && (
        <div className="rounded-control border border-line bg-surface-1 px-2.5 py-1.5 text-xs text-ink-muted">
          {topQuote ? (
            <div className="space-y-0.5">
              <span className="inline-block rounded-[4px] border border-line bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-ink">
                {topQuote.requirement}
              </span>
              <p className="text-ink leading-relaxed">
                “{highlightQuote(topQuote.quote, topQuote.requirement)}”
              </p>
            </div>
          ) : (
            <p className="text-xs italic text-ink-muted">
              <span className="not-italic font-medium text-ink">{missingReqForFallback}:</span> No
              supporting text found
            </p>
          )}
        </div>
      )}
    </div>
  );
}

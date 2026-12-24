import { Link, useSearchParams } from "react-router-dom";

import type { RankingRow, ScoringWeights } from "../../api/client";
import { DEFAULT_WEIGHTS, SIGNAL_META } from "../../config";
import { TierBadge } from "../ui/Badge";
import { EvidenceStrip } from "../ui/EvidenceStrip";
import { EmptyState } from "../ui/Primitives";

export function CompareView({
  jobId,
  rows,
  weights = DEFAULT_WEIGHTS,
  blind,
}: {
  jobId: number;
  rows: RankingRow[];
  weights?: ScoringWeights;
  blind: boolean;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const idsParam = searchParams.get("ids") ?? "";
  const parsedIds = idsParam
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);

  const selectedRows =
    parsedIds.length >= 2
      ? rows.filter((r) => parsedIds.includes(r.candidate_id)).slice(0, 3)
      : rows.slice(0, 3);

  const toggleCandidate = (cid: number) => {
    const curr = selectedRows.map((r) => r.candidate_id);
    const next = curr.includes(cid)
      ? curr.filter((id) => id !== cid)
      : curr.length < 3
        ? [...curr, cid]
        : [...curr.slice(1), cid];
    setSearchParams({ ids: next.join(",") });
  };

  if (rows.length < 2) {
    return (
      <EmptyState
        title="Need at least two screened candidates"
        description="Upload and screen at least two resumes to compare their five signals and missing skills side by side."
        action={
          <Link
            to={`/app/jobs/${jobId}/shortlist`}
            className="rounded-pill border border-line bg-surface-2 px-4 py-2 text-xs font-medium text-ink"
          >
            Back to Shortlist
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">Compare candidates</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Select 2 or 3 candidates to inspect sub-scores, missing skills, and evidence side by
            side.
          </p>
        </div>
        <Link
          to={`/app/jobs/${jobId}/shortlist`}
          className="rounded-pill border border-line bg-surface-1 px-3 py-1.5 text-xs font-medium text-ink hover:border-line-strong"
        >
          ← Back to Shortlist
        </Link>
      </div>

      <div className="flex flex-wrap gap-2 rounded-panel border border-line bg-surface-1 p-3">
        {rows.map((r) => {
          const active = selectedRows.some((s) => s.candidate_id === r.candidate_id);
          const name = !blind && r.contact?.full_name ? r.contact.full_name : r.label;
          return (
            <button
              key={r.candidate_id}
              type="button"
              onClick={() => toggleCandidate(r.candidate_id)}
              className={`rounded-pill border px-3 py-1 text-xs font-medium transition-colors ${
                active
                  ? "border-accent bg-accent/15 text-ink"
                  : "border-line bg-surface-2 text-ink-muted hover:text-ink"
              }`}
            >
              #{r.rank} {name} ({r.total_score.toFixed(1)})
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {selectedRows.map((row) => {
          const name = !blind && row.contact?.full_name ? row.contact.full_name : row.label;
          return (
            <div
              key={row.candidate_id}
              className="flex flex-col rounded-panel border border-line bg-surface-1 p-4 space-y-4"
            >
              <div className="flex items-start justify-between gap-2 border-b border-line pb-3">
                <div>
                  <p className="text-xs text-ink-muted tabular-nums">
                    Rank #{row.rank} · {row.total_experience_years.toFixed(1)} yrs exp
                  </p>
                  <h3 className="mt-0.5 font-display text-base font-semibold text-ink">{name}</h3>
                </div>
                <div className="text-right">
                  <p className="font-display text-xl font-semibold tabular-nums text-ink">
                    {row.total_score.toFixed(1)}
                  </p>
                  <TierBadge tier={row.fit_tier} />
                </div>
              </div>

              <EvidenceStrip
                breakdown={row.breakdown}
                weights={weights}
                evidence={row.evidence}
                showQuote
              />

              <div className="space-y-2 border-t border-line pt-3">
                <p className="text-xs font-medium text-ink">Signals (0–100)</p>
                {SIGNAL_META.map((sig) => {
                  const raw = row.breakdown[sig.key];
                  const val =
                    sig.key === "s_semantic" && !row.breakdown.semantic_available ? null : raw;
                  const bestVal = Math.max(
                    ...selectedRows.map((other) =>
                      sig.key === "s_semantic" && !other.breakdown.semantic_available
                        ? -1
                        : other.breakdown[sig.key],
                    ),
                  );
                  const isBest = val !== null && val === bestVal && selectedRows.length > 1;
                  return (
                    <div
                      key={sig.key}
                      className="flex items-center justify-between text-xs tabular-nums"
                    >
                      <span className="text-ink-muted">{sig.label}</span>
                      <span className={isBest ? "font-semibold text-tier-strong" : "text-ink"}>
                        {val === null ? "n/a" : Math.round(val)}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2 border-t border-line pt-3 text-xs">
                <p className="font-medium text-ink">Missing skills</p>
                <div className="flex flex-wrap gap-1.5">
                  {(row.breakdown.missing_skills ?? []).length > 0 ? (
                    row.breakdown.missing_skills!.map((sk) => (
                      <span
                        key={sk}
                        className="rounded-[4px] border border-danger/35 bg-danger/10 px-2 py-0.5 text-[11px] text-ink"
                      >
                        {sk}
                      </span>
                    ))
                  ) : (
                    <span className="text-ink-muted">None</span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

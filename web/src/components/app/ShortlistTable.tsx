import { useMemo, useState } from "react";
import { m } from "motion/react";
import { ArrowDown, ArrowUp, ArrowUpDown, GitCompare, Search, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";

import type { RankingRow, ScoringWeights, StatusUpdate } from "../../api/client";
import { CANDIDATE_STATUSES, FIT_TIERS } from "../../config";
import { DURATIONS, EASINGS } from "../../motion/motion";
import { useMotionSettings } from "../../motion/MotionProvider";
import { RankDeltaChip, TierBadge } from "../ui/Badge";
import { EvidenceStrip } from "../ui/EvidenceStrip";
import { MotionButton } from "../ui/MotionButton";
import { EmptyState } from "../ui/Primitives";

type SortCol = "rank" | "total_score" | "status";
type SortDir = "asc" | "desc";

export function ShortlistTable({
  jobId,
  rows,
  weights,
  blind,
  deltas = {},
  selectedCompareIds = [],
  onToggleCompare,
  onOpenCompare,
  onStatusChange,
  onSelectCandidate,
  onRunScreening,
  screeningPending = false,
}: {
  jobId: number;
  rows: RankingRow[];
  weights?: ScoringWeights;
  blind: boolean;
  deltas?: Record<number, number>;
  selectedCompareIds?: number[];
  onToggleCompare?: (candidateId: number) => void;
  onOpenCompare?: () => void;
  onStatusChange: (candidateId: number, status: StatusUpdate["status"]) => void;
  onSelectCandidate: (candidateId: number) => void;
  onRunScreening?: () => void;
  screeningPending?: boolean;
}) {
  const { reducedMotion } = useMotionSettings();
  const [search, setSearch] = useState("");
  const [tierFilter, setTierFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sortCol, setSortCol] = useState<SortCol>("rank");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const toggleSort = (col: SortCol) => {
    if (sortCol === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(col);
      setSortDir(col === "total_score" ? "desc" : "asc");
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (tierFilter !== "all" && r.fit_tier !== tierFilter) return false;
        if (statusFilter !== "all" && r.status !== statusFilter) return false;
        if (!q) return true;
        const matchLabel = r.label.toLowerCase().includes(q);
        const matchName = !blind && (r.contact?.full_name?.toLowerCase().includes(q) ?? false);
        return matchLabel || matchName;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortCol === "rank") cmp = a.rank - b.rank;
        else if (sortCol === "total_score") cmp = a.total_score - b.total_score;
        else cmp = a.status.localeCompare(b.status);
        return sortDir === "asc" ? cmp : -cmp;
      });
  }, [rows, tierFilter, statusFilter, search, blind, sortCol, sortDir]);

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<Sparkles className="h-5 w-5" />}
        title="No screening runs yet"
        description="Run screening to score uploaded resumes and generate a ranked shortlist with evidence."
        action={
          onRunScreening ? (
            <div className="flex flex-wrap justify-center gap-2">
              <MotionButton
                variant="app-primary"
                loading={screeningPending}
                onClick={onRunScreening}
              >
                Run screening
              </MotionButton>
              <Link
                to={`/app/jobs/${jobId}/resumes`}
                className="inline-flex h-11 items-center rounded-pill border border-line bg-surface-1 px-5 text-sm font-medium text-ink hover:border-line-strong"
              >
                Upload resumes
              </Link>
            </div>
          ) : undefined
        }
      />
    );
  }

  const ariaSortFor = (col: SortCol): "ascending" | "descending" | "none" => {
    if (sortCol !== col) return "none";
    return sortDir === "asc" ? "ascending" : "descending";
  };

  const renderSortIcon = (col: SortCol) => {
    if (sortCol !== col)
      return <ArrowUpDown className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />;
    return sortDir === "asc" ? (
      <ArrowUp className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-surface-1 p-3">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={blind ? "Filter by Candidate #…" : "Filter by name or label…"}
              aria-label="Filter candidates"
              className="h-9 w-full rounded-control border border-line bg-canvas pl-8 pr-3 text-xs text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by fit tier"
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value)}
            className="h-9 rounded-control border border-line bg-canvas px-3 text-xs text-ink focus:border-accent focus:outline-none"
          >
            <option value="all">All tiers</option>
            <option value={FIT_TIERS.STRONG}>{FIT_TIERS.STRONG}</option>
            <option value={FIT_TIERS.POTENTIAL}>{FIT_TIERS.POTENTIAL}</option>
            <option value={FIT_TIERS.LOW}>{FIT_TIERS.LOW}</option>
            <option value={FIT_TIERS.REVIEW}>{FIT_TIERS.REVIEW}</option>
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-control border border-line bg-canvas px-3 text-xs text-ink focus:border-accent focus:outline-none"
          >
            <option value="all">All statuses</option>
            {CANDIDATE_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedCompareIds.length >= 2 && onOpenCompare && (
            <MotionButton variant="app-primary" size="sm" onClick={onOpenCompare}>
              <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
              Compare ({selectedCompareIds.length})
            </MotionButton>
          )}
          <span className="text-xs text-ink-muted tabular-nums">
            Showing {filtered.length} of {rows.length}
          </span>
        </div>
      </div>

      {/* Desktop semantic table */}
      <div className="hidden overflow-x-auto rounded-panel border border-line bg-surface-1 md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line bg-surface-2/60 text-xs text-ink-muted">
              {onToggleCompare && (
                <th scope="col" className="w-10 px-3 py-3">
                  <span className="sr-only">Compare</span>
                </th>
              )}
              <th scope="col" aria-sort={ariaSortFor("rank")} className="w-24 px-3 py-3">
                <button
                  type="button"
                  onClick={() => toggleSort("rank")}
                  className="inline-flex items-center gap-1 font-medium text-ink hover:text-accent"
                >
                  Rank {renderSortIcon("rank")}
                </button>
              </th>
              <th scope="col" className="px-3 py-3 font-medium text-ink">
                Candidate
              </th>
              <th
                scope="col"
                aria-sort={ariaSortFor("total_score")}
                className="min-w-[260px] px-3 py-3"
              >
                <button
                  type="button"
                  onClick={() => toggleSort("total_score")}
                  className="inline-flex items-center gap-1 font-medium text-ink hover:text-accent"
                >
                  Score & evidence {renderSortIcon("total_score")}
                </button>
              </th>
              <th scope="col" className="px-3 py-3 font-medium text-ink">
                Fit tier
              </th>
              <th scope="col" aria-sort={ariaSortFor("status")} className="px-3 py-3">
                <button
                  type="button"
                  onClick={() => toggleSort("status")}
                  className="inline-flex items-center gap-1 font-medium text-ink hover:text-accent"
                >
                  Status {renderSortIcon("status")}
                </button>
              </th>
              <th scope="col" className="px-3 py-3 text-right font-medium text-ink">
                Inspect
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {filtered.map((row) => {
              const displayName =
                !blind && row.contact?.full_name ? row.contact.full_name : row.label;
              const checked = selectedCompareIds.includes(row.candidate_id);
              return (
                <m.tr
                  key={row.candidate_id}
                  layout={reducedMotion ? false : "position"}
                  transition={{
                    duration: reducedMotion ? 0 : DURATIONS.normal,
                    ease: EASINGS.standard,
                  }}
                  className="align-top transition-colors hover:bg-surface-2/40"
                >
                  {onToggleCompare && (
                    <td className="px-3 py-3.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!checked && selectedCompareIds.length >= 3}
                        onChange={() => onToggleCompare(row.candidate_id)}
                        aria-label={`Select ${displayName} for comparison`}
                        className="h-4 w-4 rounded border-line accent-accent"
                      />
                    </td>
                  )}
                  <td className="px-3 py-3.5 tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <span className="font-display text-base font-semibold text-ink">
                        #{row.rank}
                      </span>
                      <RankDeltaChip delta={deltas[row.candidate_id]} />
                    </div>
                  </td>
                  <td className="px-3 py-3.5">
                    <div className="font-medium text-ink">{displayName}</div>
                    {!blind && row.contact?.full_name && (
                      <div className="text-xs text-ink-muted">{row.label}</div>
                    )}
                    <div className="mt-0.5 text-xs tabular-nums text-ink-muted">
                      {row.total_experience_years.toFixed(1)} yrs exp
                    </div>
                  </td>
                  <td className="px-3 py-3.5">
                    <div className="mb-1.5 flex items-baseline justify-between gap-2">
                      <span className="font-display text-base font-semibold tabular-nums text-ink">
                        {row.total_score.toFixed(1)}
                      </span>
                      <span className="text-[11px] text-ink-muted tabular-nums">
                        {row.breakdown.matched_skills?.length ?? 0} matched ·{" "}
                        {row.breakdown.missing_skills?.length ?? 0} missing
                      </span>
                    </div>
                    <EvidenceStrip
                      breakdown={row.breakdown}
                      weights={weights}
                      evidence={row.evidence}
                      showQuote={false}
                    />
                  </td>
                  <td className="px-3 py-3.5">
                    <TierBadge tier={row.fit_tier} />
                  </td>
                  <td className="px-3 py-3.5">
                    <select
                      aria-label={`Status for ${displayName}`}
                      value={row.status}
                      onChange={(e) =>
                        onStatusChange(row.candidate_id, e.target.value as StatusUpdate["status"])
                      }
                      className="rounded-control border border-line bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink focus:border-accent focus:outline-none"
                    >
                      {CANDIDATE_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-3.5 text-right">
                    <MotionButton
                      variant="app-secondary"
                      size="sm"
                      hover="none"
                      onClick={() => onSelectCandidate(row.candidate_id)}
                    >
                      Details
                    </MotionButton>
                  </td>
                </m.tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked cards (< md) */}
      <div className="space-y-3 md:hidden">
        {filtered.map((row) => {
          const displayName = !blind && row.contact?.full_name ? row.contact.full_name : row.label;
          return (
            <div
              key={row.candidate_id}
              className="rounded-panel border border-line bg-surface-1 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm font-semibold tabular-nums text-ink-muted">
                      #{row.rank}
                    </span>
                    <RankDeltaChip delta={deltas[row.candidate_id]} />
                    <span className="font-medium text-ink">{displayName}</span>
                  </div>
                  <p className="mt-0.5 text-xs tabular-nums text-ink-muted">
                    Score {row.total_score.toFixed(1)} · {row.total_experience_years.toFixed(1)} yrs
                    exp
                  </p>
                </div>
                <TierBadge tier={row.fit_tier} />
              </div>

              <EvidenceStrip
                breakdown={row.breakdown}
                weights={weights}
                evidence={row.evidence}
                showQuote={false}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                <select
                  aria-label={`Status for ${displayName}`}
                  value={row.status}
                  onChange={(e) =>
                    onStatusChange(row.candidate_id, e.target.value as StatusUpdate["status"])
                  }
                  className="rounded-control border border-line bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink"
                >
                  {CANDIDATE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <MotionButton
                  variant="app-secondary"
                  size="sm"
                  hover="none"
                  onClick={() => onSelectCandidate(row.candidate_id)}
                >
                  Inspect
                </MotionButton>
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-ink-muted">
        Decision support only: a person sets every status and makes every hiring decision. Rejecting
        never hides a candidate row.
      </p>
    </div>
  );
}

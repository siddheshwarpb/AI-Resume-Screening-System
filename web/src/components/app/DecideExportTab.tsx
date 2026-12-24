import { useState } from "react";
import { Download, FileText } from "lucide-react";

import {
  api,
  type JobDetailOut,
  type RankingRow,
  type ScoringWeights,
  type StatusUpdate,
} from "../../api/client";
import { CANDIDATE_STATUSES, DEFAULT_WEIGHTS } from "../../config";
import { TierBadge } from "../ui/Badge";
import { MotionButton } from "../ui/MotionButton";
import { useToast } from "../ui/Overlays";
import { EmptyState } from "../ui/Primitives";

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function buildMarkdownSummary(
  job: JobDetailOut,
  rows: RankingRow[],
  weights: ScoringWeights,
  blind: boolean,
): string {
  const lines: string[] = [
    `# Screening Summary: ${job.role_title}`,
    `Generated: ${new Date().toISOString()}`,
    `Mode: ${blind ? "Blind Screening (identities masked)" : "Unblinded"}`,
    `Weights: Skills ${(weights.w1 * 100).toFixed(0)}%, Semantic ${(weights.w2 * 100).toFixed(0)}%, Lexical ${(weights.w3 * 100).toFixed(0)}%, Experience ${(weights.w4 * 100).toFixed(0)}%, Education ${(weights.w5 * 100).toFixed(0)}%`,
    "",
    "## Ranked Candidates",
    "",
  ];

  for (const r of rows) {
    const name = !blind && r.contact?.full_name ? `${r.contact.full_name} (${r.label})` : r.label;
    lines.push(
      `### #${r.rank} — ${name} · ${r.total_score.toFixed(1)} (${r.fit_tier}) [${r.status}]`,
    );
    if (r.summary) lines.push(r.summary);
    if (r.breakdown.missing_skills?.length) {
      lines.push(`- Missing skills: ${r.breakdown.missing_skills.join(", ")}`);
    }
    if (r.evidence.length) {
      lines.push(`- Top evidence (${r.evidence[0]!.requirement}): "${r.evidence[0]!.quote}"`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

export function DecideExportTab({
  job,
  rows,
  weights = DEFAULT_WEIGHTS,
  blind,
  runId,
  onStatusChange,
  onSelectCandidate,
}: {
  job: JobDetailOut;
  rows: RankingRow[];
  weights?: ScoringWeights;
  blind: boolean;
  runId?: number | null;
  onStatusChange: (candidateId: number, status: StatusUpdate["status"]) => void;
  onSelectCandidate: (candidateId: number) => void;
}) {
  const { pushToast } = useToast();
  const [exportingCsv, setExportingCsv] = useState(false);

  const handleCsvExport = async () => {
    setExportingCsv(true);
    try {
      const { blob, filename } = await api.downloadRankingsCsv(job.id, { blind, runId });
      triggerDownload(blob, filename);
      pushToast(`Exported ${filename} (${blind ? "blind" : "unblinded"}).`, "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "CSV export failed.", "error");
    } finally {
      setExportingCsv(false);
    }
  };

  const handleMdExport = () => {
    const md = buildMarkdownSummary(job, rows, weights, blind);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const filename = `job_${job.id}_summary_${blind ? "blind" : "named"}.md`;
    triggerDownload(blob, filename);
    pushToast(`Downloaded ${filename}.`, "success");
  };

  if (rows.length === 0) {
    return (
      <EmptyState
        title="Nothing to export yet"
        description="Run screening first to populate candidate statuses and export your shortlist."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-line bg-surface-1 p-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">5. Decide and export</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Exports respect your active Blind Screening setting (
            {blind ? "Blind ON" : "Identities shown"}). Formula injection prefixes are neutralized
            server-side in CSV output.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <MotionButton
            type="button"
            variant="app-primary"
            size="sm"
            loading={exportingCsv}
            onClick={handleCsvExport}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </MotionButton>
          <MotionButton type="button" variant="app-secondary" size="sm" onClick={handleMdExport}>
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Export Markdown summary
          </MotionButton>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {CANDIDATE_STATUSES.map((statusGroup) => {
          const groupRows = rows.filter((r) => r.status === statusGroup);
          return (
            <section
              key={statusGroup}
              className="rounded-panel border border-line bg-surface-1 p-4 space-y-3"
            >
              <div className="flex items-center justify-between border-b border-line pb-2">
                <h3 className="font-display text-sm font-semibold text-ink">{statusGroup}</h3>
                <span className="rounded-pill border border-line bg-surface-2 px-2 py-0.5 text-xs tabular-nums text-ink-muted">
                  {groupRows.length}
                </span>
              </div>

              {groupRows.length === 0 ? (
                <p className="text-xs text-ink-muted">No candidates in {statusGroup}.</p>
              ) : (
                <ul className="space-y-2">
                  {groupRows.map((row) => {
                    const name =
                      !blind && row.contact?.full_name ? row.contact.full_name : row.label;
                    return (
                      <li
                        key={row.candidate_id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-canvas px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <button
                            type="button"
                            onClick={() => onSelectCandidate(row.candidate_id)}
                            className="font-medium text-ink hover:text-accent text-left"
                          >
                            #{row.rank} {name}
                          </button>
                          <div className="flex flex-wrap items-center gap-2 tabular-nums text-ink-muted">
                            <span>Score {row.total_score.toFixed(1)}</span>
                            <TierBadge tier={row.fit_tier} />
                          </div>
                        </div>

                        <select
                          aria-label={`Decision status for ${name}`}
                          value={row.status}
                          onChange={(e) =>
                            onStatusChange(
                              row.candidate_id,
                              e.target.value as StatusUpdate["status"],
                            )
                          }
                          className="rounded-control border border-line bg-surface-1 px-2 py-1 text-xs text-ink"
                        >
                          {CANDIDATE_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

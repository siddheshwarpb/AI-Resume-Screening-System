import { useState } from "react";
import { AlertTriangle, FileText, HelpCircle, Mail, MapPin, Phone, Trash2 } from "lucide-react";

import type { RankingRow, ScoringWeights, StatusUpdate } from "../../api/client";
import { CANDIDATE_STATUSES, DEFAULT_WEIGHTS } from "../../config";
import { computeContributions } from "../../utils/scoring";
import { TierBadge } from "../ui/Badge";
import { EvidenceStrip } from "../ui/EvidenceStrip";
import { MotionButton } from "../ui/MotionButton";
import { Dialog, Drawer } from "../ui/Overlays";
import { NotesPanel } from "./NotesPanel";

export function CandidateDrawer({
  candidate,
  weights = DEFAULT_WEIGHTS,
  blind,
  open,
  onClose,
  onStatusChange,
  onDeleteCandidate,
  deleting = false,
}: {
  candidate: RankingRow | null;
  weights?: ScoringWeights;
  blind: boolean;
  open: boolean;
  onClose: () => void;
  onStatusChange: (candidateId: number, status: StatusUpdate["status"]) => void;
  onDeleteCandidate: (candidateId: number) => void;
  deleting?: boolean;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!candidate) {
    return (
      <Drawer open={open} onClose={onClose} title="Candidate details">
        <p className="text-sm text-ink-muted">Candidate not found in the active screening run.</p>
      </Drawer>
    );
  }

  const displayName =
    !blind && candidate.contact?.full_name ? candidate.contact.full_name : candidate.label;
  const contributions = computeContributions(weights, candidate.breakdown);

  return (
    <>
      <Drawer open={open} onClose={onClose} title={displayName}>
        <div className="space-y-6 pb-8">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-surface-1 p-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-2xl font-semibold tabular-nums text-ink">
                  {candidate.total_score.toFixed(1)}
                </span>
                <TierBadge tier={candidate.fit_tier} />
              </div>
              <p className="text-xs text-ink-muted tabular-nums">
                Rank #{candidate.rank} · {candidate.total_experience_years.toFixed(1)} yrs
                experience
                {!blind && candidate.contact?.full_name ? ` · ${candidate.label}` : ""}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Candidate decision status"
                value={candidate.status}
                onChange={(e) =>
                  onStatusChange(candidate.candidate_id, e.target.value as StatusUpdate["status"])
                }
                className="rounded-control border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink focus:border-accent focus:outline-none"
              >
                {CANDIDATE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!blind && candidate.contact && (
            <section className="rounded-panel border border-line bg-surface-1 p-4 space-y-2">
              <h3 className="text-xs font-medium uppercase tracking-wider text-ink-muted">
                Contact & source file
              </h3>
              <div className="flex flex-wrap gap-4 text-xs text-ink">
                {candidate.contact.email && (
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                    {candidate.contact.email}
                  </span>
                )}
                {candidate.contact.phone && (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                    {candidate.contact.phone}
                  </span>
                )}
                {candidate.contact.location && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                    {candidate.contact.location}
                  </span>
                )}
                {candidate.filename && (
                  <span className="inline-flex items-center gap-1.5 text-ink-muted">
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    {candidate.filename}
                  </span>
                )}
              </div>
              {candidate.contact.links && candidate.contact.links.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1 text-xs text-ink-muted">
                  {candidate.contact.links.map((lk) => (
                    <span key={lk} className="rounded border border-line bg-surface-2 px-2 py-0.5">
                      {lk}
                    </span>
                  ))}
                </div>
              )}
            </section>
          )}

          {(candidate.breakdown.knockout_flags?.length ?? 0) > 0 && (
            <div
              role="alert"
              className="rounded-panel border border-tier-review/45 bg-tier-review/10 p-4 space-y-1"
            >
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-tier-review">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                Knockout rule triggered (needs review)
              </p>
              <ul className="list-disc pl-5 text-xs text-ink">
                {candidate.breakdown.knockout_flags!.map((flag, i) => (
                  <li key={i}>{flag}</li>
                ))}
              </ul>
            </div>
          )}

          <section className="space-y-3">
            <h3 className="font-display text-sm font-semibold text-ink">Score breakdown</h3>
            <EvidenceStrip
              breakdown={candidate.breakdown}
              weights={weights}
              evidence={candidate.evidence}
              compact={false}
              showQuote={false}
            />
            <div className="overflow-hidden rounded-panel border border-line bg-surface-1">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-line bg-surface-2/60 text-ink-muted">
                    <th scope="col" className="px-3 py-2 font-medium">
                      Signal
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium text-right">
                      Sub-score
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium text-right">
                      Weight
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium text-right">
                      Contribution
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line tabular-nums">
                  {contributions.map((c) => (
                    <tr key={c.key}>
                      <td className="px-3 py-2 font-medium text-ink">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-sm"
                            style={{ backgroundColor: c.colorVar }}
                            aria-hidden="true"
                          />
                          {c.label}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right text-ink-muted">
                        {c.subScore === null ? "Unavailable" : `${Math.round(c.subScore)} / 100`}
                      </td>
                      <td className="px-3 py-2 text-right text-ink-muted">
                        {Math.round(c.effectiveWeight * 100)}%
                      </td>
                      <td className="px-3 py-2 text-right font-medium text-ink">
                        +{c.points.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="font-display text-sm font-semibold text-ink">Summary</h3>
            <p className="rounded-panel border border-line bg-surface-1 p-3.5 text-xs leading-relaxed text-ink">
              {candidate.summary || "No summary available."}
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-display text-sm font-semibold text-ink">Verbatim evidence</h3>
            {candidate.evidence.length === 0 ? (
              <p className="rounded-panel border border-line bg-surface-1 p-3.5 text-xs italic text-ink-muted">
                No supporting text found in the resume for the queried requirements.
              </p>
            ) : (
              <div className="space-y-2">
                {candidate.evidence.map((ev, idx) => (
                  <div
                    key={`${ev.requirement}-${idx}`}
                    className="rounded-panel border border-line bg-surface-1 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between text-[11px] text-ink-muted">
                      <span className="rounded-[4px] border border-line bg-surface-2 px-1.5 py-0.5 font-medium text-ink">
                        {ev.requirement}
                      </span>
                      <span className="capitalize">{ev.section}</span>
                    </div>
                    <p className="leading-relaxed text-ink">“{ev.quote}”</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-panel border border-line bg-surface-1 p-3.5 space-y-2">
              <h3 className="text-xs font-semibold text-tier-strong">Matched skills</h3>
              <div className="flex flex-wrap gap-1.5">
                {(candidate.breakdown.matched_skills ?? []).length > 0 ? (
                  candidate.breakdown.matched_skills!.map((sk) => (
                    <span
                      key={sk}
                      className="rounded-[4px] border border-tier-strong/35 bg-tier-strong/10 px-2 py-0.5 text-[11px] text-ink"
                    >
                      {sk}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-ink-muted">None matched</span>
                )}
              </div>
            </div>
            <div className="rounded-panel border border-line bg-surface-1 p-3.5 space-y-2">
              <h3 className="text-xs font-semibold text-danger">Missing skills & gaps</h3>
              <div className="flex flex-wrap gap-1.5">
                {(candidate.breakdown.missing_skills ?? []).length > 0 ? (
                  candidate.breakdown.missing_skills!.map((sk) => (
                    <span
                      key={sk}
                      className="rounded-[4px] border border-danger/35 bg-danger/10 px-2 py-0.5 text-[11px] text-ink"
                    >
                      {sk}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-ink-muted">No missing required skills</span>
                )}
              </div>
              {candidate.gaps.length > 0 && (
                <ul className="list-disc pl-4 pt-1 text-xs text-ink-muted space-y-0.5">
                  {candidate.gaps.map((g, i) => (
                    <li key={i}>{g}</li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-ink">
                Suggested interview questions
              </h3>
              <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                <HelpCircle className="h-3 w-3" aria-hidden="true" />
                Template-based from gaps
              </span>
            </div>
            {candidate.interview_questions.length === 0 ? (
              <p className="text-xs text-ink-muted">No follow-up prompts generated.</p>
            ) : (
              <ul className="space-y-2">
                {candidate.interview_questions.map((q, i) => (
                  <li
                    key={i}
                    className="rounded-control border border-line bg-surface-1 px-3.5 py-2.5 text-xs text-ink"
                  >
                    {q}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <NotesPanel candidateId={candidate.candidate_id} />

          <div className="border-t border-line pt-4 flex items-center justify-between">
            <span className="text-xs text-ink-muted">
              Remove this candidate and all stored resume data?
            </span>
            <MotionButton
              type="button"
              variant="danger"
              size="sm"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete candidate
            </MotionButton>
          </div>
        </div>
      </Drawer>

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Delete ${displayName}?`}
        description="This permanently removes this candidate's uploaded resume, scores, and recruiter notes from the database."
      >
        <div className="flex justify-end gap-2">
          <MotionButton
            type="button"
            variant="app-secondary"
            size="sm"
            onClick={() => setConfirmDelete(false)}
          >
            Cancel
          </MotionButton>
          <MotionButton
            type="button"
            variant="danger"
            size="sm"
            loading={deleting}
            onClick={() => {
              setConfirmDelete(false);
              onDeleteCandidate(candidate.candidate_id);
            }}
          >
            Delete candidate
          </MotionButton>
        </div>
      </Dialog>
    </>
  );
}

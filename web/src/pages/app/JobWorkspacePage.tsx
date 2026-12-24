import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";

import {
  api,
  type KnockoutRule,
  type RankingsOut,
  type ScoringWeights,
  type StatusUpdate,
} from "../../api/client";
import { CandidateDrawer } from "../../components/app/CandidateDrawer";
import { CompareView } from "../../components/app/CompareView";
import { DecideExportTab } from "../../components/app/DecideExportTab";
import { FileDropzone } from "../../components/app/FileDropzone";
import { ShortlistTable } from "../../components/app/ShortlistTable";
import { WeightsPanel } from "../../components/app/WeightsPanel";
import { WorkflowShell } from "../../components/app/WorkflowShell";
import { MotionButton } from "../../components/ui/MotionButton";
import { useToast } from "../../components/ui/Overlays";
import { ErrorBanner, Skeleton } from "../../components/ui/Primitives";
import { appActions, useAppStore } from "../../store/appStore";
import { computeRankDeltas } from "../../utils/scoring";

export default function JobWorkspacePage({ step }: { step: string }) {
  const { jobId: jobIdParam, candidateId: candidateIdParam } = useParams();
  const jobId = Number(jobIdParam);
  const [searchParams, setSearchParams] = useSearchParams();
  const runIdParam = searchParams.get("run_id");
  const selectedRunId = runIdParam ? Number(runIdParam) : null;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { pushToast } = useToast();

  const defaultBlind = useAppStore((s) => s.prefs.defaultBlind);
  const sessionBlind = useAppStore((s) => s.sessionBlindByJob[jobId]);
  const blind = sessionBlind ?? defaultBlind;

  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [deltas, setDeltas] = useState<Record<number, number>>({});

  useEffect(() => {
    setCompareIds([]);
    setDeltas({});
  }, [jobId]);

  const jobQ = useQuery({
    queryKey: ["job", jobId],
    queryFn: () => api.getJob(jobId),
    enabled: Number.isFinite(jobId) && jobId > 0,
  });

  const limitsQ = useQuery({
    queryKey: ["limits"],
    queryFn: () => api.limits(),
    staleTime: 60_000,
  });

  const runsQ = useQuery({
    queryKey: ["runs", jobId],
    queryFn: () => api.listRuns(jobId),
    enabled: Number.isFinite(jobId) && jobId > 0,
  });

  const rankingsQ = useQuery({
    queryKey: ["rankings", jobId, blind, selectedRunId],
    queryFn: () => api.getRankings(jobId, { blind, runId: selectedRunId }),
    enabled: Number.isFinite(jobId) && jobId > 0,
    retry: (count, err) => {
      if (
        err &&
        typeof err === "object" &&
        "status" in err &&
        (err as { status: number }).status === 404
      ) {
        return false;
      }
      return count < 1;
    },
  });

  const screenMut = useMutation({
    mutationFn: (opts?: { weights?: ScoringWeights; knockouts?: KnockoutRule[] }) =>
      api.screenJob(
        jobId,
        {
          weights: opts?.weights ?? null,
          knockout_rules: opts?.knockouts ?? null,
        },
        blind,
      ),
    onSuccess: (data) => {
      const prevRows = rankingsQ.data?.rankings ?? [];
      if (prevRows.length > 0) {
        setDeltas(computeRankDeltas(prevRows, data.rankings));
      } else {
        setDeltas({});
      }
      qc.setQueryData(["rankings", jobId, blind, null], data);
      qc.invalidateQueries({ queryKey: ["runs", jobId] });
      qc.invalidateQueries({ queryKey: ["jobs"] });
      setSearchParams({});
      pushToast("Screening finished.", "success");
      if (step !== "shortlist") {
        navigate(`/app/jobs/${jobId}/shortlist`);
      }
    },
    onError: (err) => {
      pushToast(err instanceof Error ? err.message : "Could not run screening.", "error");
    },
  });

  const statusMut = useMutation({
    mutationFn: ({
      candidateId,
      status,
    }: {
      candidateId: number;
      status: StatusUpdate["status"];
    }) => api.updateCandidateStatus(candidateId, status),
    onMutate: async ({ candidateId, status }) => {
      const key = ["rankings", jobId, blind, selectedRunId];
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<RankingsOut>(key);
      if (prev) {
        qc.setQueryData<RankingsOut>(key, {
          ...prev,
          rankings: prev.rankings.map((r) =>
            r.candidate_id === candidateId ? { ...r, status } : r,
          ),
        });
      }
      return { prev, key };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData(ctx.key, ctx.prev);
      }
      pushToast(err instanceof Error ? err.message : "Could not update status.", "error");
    },
    onSuccess: (_data, vars) => {
      pushToast(`Status updated to ${vars.status}.`, "success");
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["rankings", jobId] });
    },
  });

  const deleteCandidateMut = useMutation({
    mutationFn: (candidateId: number) => api.deleteCandidate(candidateId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rankings", jobId] });
      qc.invalidateQueries({ queryKey: ["job", jobId] });
      qc.invalidateQueries({ queryKey: ["jobs"] });
      pushToast("Candidate deleted.", "success");
      navigate(`/app/jobs/${jobId}/shortlist`);
    },
    onError: (err) => {
      pushToast(err instanceof Error ? err.message : "Could not delete candidate.", "error");
    },
  });

  const deleteJobMut = useMutation({
    mutationFn: () => api.deleteJob(jobId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["jobs"] });
      pushToast("Job deleted.", "success");
      navigate("/app");
    },
    onError: (err) => {
      pushToast(err instanceof Error ? err.message : "Could not delete job.", "error");
    },
  });

  if (!Number.isFinite(jobId) || jobId <= 0) {
    return <Navigate to="/app" replace />;
  }

  if (jobQ.isLoading) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (jobQ.isError) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <ErrorBanner error={jobQ.error} onRetry={() => jobQ.refetch()} />
      </div>
    );
  }

  const job = jobQ.data!;
  const maxFileSizeMb = limitsQ.data?.max_file_size_mb ?? 10;
  const maxBatchFiles = limitsQ.data?.max_batch_files ?? 50;

  const noRunYet =
    rankingsQ.isError &&
    typeof rankingsQ.error === "object" &&
    rankingsQ.error !== null &&
    "status" in rankingsQ.error &&
    (rankingsQ.error as { status: number }).status === 404;

  const rankingsRows = rankingsQ.data?.rankings ?? [];
  const activeWeights = rankingsQ.data?.weights ?? job.requirements.weights;
  const activeKnockouts = rankingsQ.data?.knockout_rules ?? job.requirements.knockout_rules ?? [];
  const activeCandidateId = candidateIdParam ? Number(candidateIdParam) : null;
  const selectedCandidate =
    activeCandidateId !== null
      ? (rankingsRows.find((r) => r.candidate_id === activeCandidateId) ?? null)
      : null;

  const toggleCompare = (cid: number) => {
    setCompareIds((prev) =>
      prev.includes(cid)
        ? prev.filter((id) => id !== cid)
        : prev.length < 3
          ? [...prev, cid]
          : prev,
    );
  };

  return (
    <WorkflowShell
      jobId={jobId}
      roleTitle={job.role_title}
      candidateCount={job.candidate_count}
      activeStep={step}
      blind={blind}
      onBlindChange={(next) => appActions.setJobBlind(jobId, next)}
      onDeleteJob={() => deleteJobMut.mutate()}
      deleting={deleteJobMut.isPending}
    >
      {step === "jd" && (
        <div className="max-w-4xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold text-ink">Saved job description</h2>
            <Link to={`/app/jobs/${jobId}/requirements`}>
              <MotionButton variant="app-primary" size="sm" icon="arrow">
                Review requirements
              </MotionButton>
            </Link>
          </div>
          <pre className="whitespace-pre-wrap rounded-panel border border-line bg-surface-1 p-5 font-sans text-sm leading-relaxed text-ink">
            {job.jd_text}
          </pre>
        </div>
      )}

      {step === "requirements" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-ink">
                2. Extracted job requirements
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                Verified fields extracted from your job description and used to score resumes.
              </p>
            </div>
            <Link to={`/app/jobs/${jobId}/resumes`}>
              <MotionButton variant="app-primary" size="sm" icon="arrow">
                Continue to Resumes
              </MotionButton>
            </Link>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-panel border border-line bg-surface-1 p-5 space-y-4">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-ink-muted">Role title</p>
                  <p className="mt-0.5 font-medium text-ink">{job.requirements.role_title}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-muted">Seniority</p>
                  <p className="mt-0.5 font-medium capitalize text-ink">
                    {job.requirements.seniority_level}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-ink-muted">Minimum years</p>
                  <p className="mt-0.5 font-medium tabular-nums text-ink">
                    {job.requirements.min_years_experience ?? "Not specified"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-ink-muted">Required education</p>
                  <p className="mt-0.5 font-medium capitalize text-ink">
                    {job.requirements.required_education?.replace(/_/g, " ") ?? "Not specified"}
                  </p>
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-ink-muted">Must-have skills</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(job.requirements.must_have_skills ?? []).length > 0 ? (
                    job.requirements.must_have_skills!.map((s) => (
                      <span
                        key={s.name}
                        className="rounded-control border border-accent/35 bg-accent/10 px-2.5 py-1 text-xs font-medium text-ink"
                      >
                        {s.canonical_name || s.name}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-ink-muted">None extracted</span>
                  )}
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-ink-muted">Nice-to-have skills</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(job.requirements.nice_to_have_skills ?? []).length > 0 ? (
                    job.requirements.nice_to_have_skills!.map((s) => (
                      <span
                        key={s.name}
                        className="rounded-control border border-line bg-surface-2 px-2.5 py-1 text-xs text-ink-muted"
                      >
                        {s.canonical_name || s.name}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-ink-muted">None extracted</span>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-panel border border-line bg-surface-1 p-5 space-y-4">
              <div>
                <p className="text-xs font-medium text-ink-muted">Key responsibilities</p>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-ink">
                  {(job.requirements.key_responsibilities ?? []).length > 0 ? (
                    job.requirements.key_responsibilities!.map((r, i) => <li key={i}>{r}</li>)
                  ) : (
                    <li className="list-none text-ink-muted">None extracted</li>
                  )}
                </ul>
              </div>
              <div>
                <p className="text-xs font-medium text-ink-muted">Domain keywords</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(job.requirements.domain_keywords ?? []).map((kw) => (
                    <span
                      key={kw}
                      className="rounded-control border border-line bg-surface-2 px-2 py-0.5 text-xs text-ink-muted"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <WeightsPanel
            key={`req-weights-${jobId}-${rankingsQ.data?.run_id ?? 0}`}
            initialWeights={activeWeights}
            initialKnockouts={activeKnockouts}
            hasCachedRun={rankingsRows.length > 0}
            pending={screenMut.isPending}
            onRerank={(weights, knockouts) => screenMut.mutate({ weights, knockouts })}
          />
        </div>
      )}

      {step === "resumes" && (
        <div className="max-w-4xl space-y-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-ink">3. Upload resumes</h2>
            <p className="mt-1 text-xs text-ink-muted">
              Duplicates, empty files, and hidden prompt-injection text are checked automatically.
            </p>
          </div>

          <FileDropzone
            jobId={jobId}
            maxFileSizeMb={maxFileSizeMb}
            maxBatchFiles={maxBatchFiles}
            onUploaded={() => {
              qc.invalidateQueries({ queryKey: ["job", jobId] });
              qc.invalidateQueries({ queryKey: ["jobs"] });
            }}
            onRunScreening={() => screenMut.mutate(undefined)}
            screeningPending={screenMut.isPending}
          />
        </div>
      )}

      {step === "shortlist" && (
        <div className="space-y-5">
          {rankingsRows.length > 0 && (
            <WeightsPanel
              key={`sl-weights-${jobId}-${rankingsQ.data?.run_id ?? 0}`}
              initialWeights={activeWeights}
              initialKnockouts={activeKnockouts}
              hasCachedRun
              pending={screenMut.isPending}
              onRerank={(weights, knockouts) => screenMut.mutate({ weights, knockouts })}
            />
          )}

          {rankingsQ.isLoading && (
            <div className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          )}

          {rankingsQ.isError && !noRunYet && (
            <ErrorBanner error={rankingsQ.error} onRetry={() => rankingsQ.refetch()} />
          )}

          {!rankingsQ.isLoading && (noRunYet || rankingsQ.data) && (
            <ShortlistTable
              jobId={jobId}
              rows={rankingsRows}
              weights={activeWeights}
              blind={blind}
              deltas={deltas}
              selectedCompareIds={compareIds}
              onToggleCompare={toggleCompare}
              onOpenCompare={() =>
                navigate(`/app/jobs/${jobId}/compare?ids=${compareIds.join(",")}`)
              }
              onStatusChange={(candidateId, status) => statusMut.mutate({ candidateId, status })}
              onSelectCandidate={(cid) => navigate(`/app/jobs/${jobId}/shortlist/${cid}`)}
              onRunScreening={() => screenMut.mutate(undefined)}
              screeningPending={screenMut.isPending}
            />
          )}

          <CandidateDrawer
            open={activeCandidateId !== null}
            candidate={selectedCandidate}
            weights={activeWeights}
            blind={blind}
            onClose={() => navigate(`/app/jobs/${jobId}/shortlist`)}
            onStatusChange={(candidateId, status) => statusMut.mutate({ candidateId, status })}
            onDeleteCandidate={(cid) => deleteCandidateMut.mutate(cid)}
            deleting={deleteCandidateMut.isPending}
          />
        </div>
      )}

      {step === "compare" && (
        <CompareView jobId={jobId} rows={rankingsRows} weights={activeWeights} blind={blind} />
      )}

      {step === "decide" && (
        <DecideExportTab
          job={job}
          rows={rankingsRows}
          weights={activeWeights}
          blind={blind}
          runId={selectedRunId ?? rankingsQ.data?.run_id}
          onStatusChange={(candidateId, status) => statusMut.mutate({ candidateId, status })}
          onSelectCandidate={(cid) => navigate(`/app/jobs/${jobId}/shortlist/${cid}`)}
        />
      )}

      {step === "runs" && (
        <div className="space-y-4">
          <h2 className="font-display text-lg font-semibold text-ink">Screening runs</h2>
          {runsQ.isLoading && <Skeleton className="h-24 w-full" />}
          {runsQ.isError && <ErrorBanner error={runsQ.error} onRetry={() => runsQ.refetch()} />}
          {runsQ.data && runsQ.data.length === 0 && (
            <p className="text-sm text-ink-muted">No screening runs recorded yet for this job.</p>
          )}
          {runsQ.data && runsQ.data.length > 0 && (
            <ul className="space-y-3">
              {runsQ.data.map((run) => (
                <li
                  key={run.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-line bg-surface-1 px-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-medium text-ink">Run #{run.id}</p>
                    <p className="text-xs text-ink-muted">
                      {new Date(run.created_at).toLocaleString()} · Weights:{" "}
                      {Math.round(run.weights.w1 * 100)}/{Math.round(run.weights.w2 * 100)}/
                      {Math.round(run.weights.w3 * 100)}/{Math.round(run.weights.w4 * 100)}/
                      {Math.round(run.weights.w5 * 100)}
                    </p>
                  </div>
                  <Link
                    to={`/app/jobs/${jobId}/shortlist?run_id=${run.id}`}
                    className="rounded-pill border border-line bg-surface-2 px-3 py-1.5 text-xs font-medium text-ink hover:border-line-strong"
                  >
                    View rankings
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </WorkflowShell>
  );
}

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Briefcase, Plus, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";

import { api } from "../../api/client";
import { MotionButton } from "../../components/ui/MotionButton";
import { Dialog, useToast } from "../../components/ui/Overlays";
import { EmptyState, ErrorBanner, Skeleton } from "../../components/ui/Primitives";

export default function JobsHomePage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; title: string } | null>(null);

  const jobsQ = useQuery({
    queryKey: ["jobs"],
    queryFn: () => api.listJobs(50, 0),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => api.deleteJob(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["jobs"] });
      pushToast("Job deleted.", "success");
      setDeleteTarget(null);
    },
    onError: (err) => {
      pushToast(err instanceof Error ? err.message : "Could not delete job.", "error");
    },
  });

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ink">Jobs</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Select a job to review candidates, adjust weights, or upload more resumes.
          </p>
        </div>
        <Link to="/app/jobs/new">
          <MotionButton variant="app-primary">
            <Plus className="h-4 w-4" aria-hidden="true" />
            New job
          </MotionButton>
        </Link>
      </div>

      {jobsQ.isLoading && (
        <div className="space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      )}

      {jobsQ.isError && <ErrorBanner error={jobsQ.error} onRetry={() => jobsQ.refetch()} />}

      {jobsQ.data && jobsQ.data.jobs.length === 0 && (
        <EmptyState
          icon={<Briefcase className="h-5 w-5" />}
          title="Create your first job"
          description="Paste a job description to extract skills and screening criteria, then upload resumes."
          action={
            <Link to="/app/jobs/new">
              <MotionButton variant="app-primary">New job</MotionButton>
            </Link>
          }
        />
      )}

      {jobsQ.data && jobsQ.data.jobs.length > 0 && (
        <div className="overflow-hidden rounded-panel border border-line bg-surface-1">
          <ul className="divide-y divide-line">
            {jobsQ.data.jobs.map((job) => {
              const target =
                job.latest_run_id !== null && job.latest_run_id !== undefined
                  ? `/app/jobs/${job.id}/shortlist`
                  : job.candidate_count > 0
                    ? `/app/jobs/${job.id}/resumes`
                    : `/app/jobs/${job.id}/requirements`;
              return (
                <li
                  key={job.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 hover:bg-surface-2/40"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <Link
                      to={target}
                      className="block truncate font-display text-base font-medium text-ink hover:text-accent"
                    >
                      {job.role_title}
                    </Link>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted tabular-nums">
                      <span>
                        {job.candidate_count}{" "}
                        {job.candidate_count === 1 ? "candidate" : "candidates"}
                      </span>
                      <span>
                        {job.latest_run_id
                          ? `Latest run #${job.latest_run_id}`
                          : "Not screened yet"}
                      </span>
                      <span>Created {new Date(job.created_at).toLocaleDateString()}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link to={target}>
                      <MotionButton variant="app-secondary" size="sm" hover="none">
                        Open workspace
                      </MotionButton>
                    </Link>
                    <button
                      type="button"
                      aria-label={`Delete ${job.role_title}`}
                      onClick={() => setDeleteTarget({ id: job.id, title: job.role_title })}
                      className="flex h-9 w-9 items-center justify-center rounded-pill border border-line text-ink-muted hover:border-danger/50 hover:text-danger"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete “${deleteTarget?.title}”?`}
        description="This permanently deletes the job, uploaded resumes, scores, and recruiter notes."
      >
        <div className="flex justify-end gap-2">
          <MotionButton variant="app-secondary" size="sm" onClick={() => setDeleteTarget(null)}>
            Cancel
          </MotionButton>
          <MotionButton
            variant="danger"
            size="sm"
            loading={deleteMut.isPending}
            onClick={() => deleteTarget && deleteMut.mutate(deleteTarget.id)}
          >
            Delete job
          </MotionButton>
        </div>
      </Dialog>
    </div>
  );
}

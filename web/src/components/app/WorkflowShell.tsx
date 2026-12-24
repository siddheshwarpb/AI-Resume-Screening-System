import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Moon, Settings as SettingsIcon, Sun, Trash2 } from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";

import { api } from "../../api/client";
import { PRODUCT_NAME } from "../../config";
import { appActions, useAppStore } from "../../store/appStore";
import { MotionButton } from "../ui/MotionButton";
import { Dialog } from "../ui/Overlays";
import { HealthDot } from "../ui/Primitives";
import { BlindToggle } from "./BlindToggle";

export function AppTopBar() {
  const theme = useAppStore((s) => s.prefs.theme);
  const location = useLocation();

  const healthQ = useQuery({
    queryKey: ["health"],
    queryFn: () => api.health(),
    retry: false,
    staleTime: 30_000,
  });

  const healthStatus = healthQ.isLoading ? "checking" : healthQ.isError ? "error" : "ok";

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface-1">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link to="/" className="font-display text-sm font-semibold tracking-tight text-ink">
            {PRODUCT_NAME}
          </Link>
          <nav aria-label="Workspace navigation" className="flex items-center gap-1">
            <NavLink
              to="/app"
              end={location.pathname === "/app"}
              className={({ isActive }) =>
                `rounded-pill px-3 py-1.5 text-xs font-medium transition-colors ${
                  isActive || location.pathname.startsWith("/app/jobs")
                    ? "bg-surface-2 text-ink"
                    : "text-ink-muted hover:text-ink"
                }`
              }
            >
              Jobs
            </NavLink>
            <NavLink
              to="/app/settings"
              className={({ isActive }) =>
                `inline-flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-xs font-medium transition-colors ${
                  isActive ? "bg-surface-2 text-ink" : "text-ink-muted hover:text-ink"
                }`
              }
            >
              <SettingsIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Settings
            </NavLink>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <HealthDot status={healthStatus} />
          <button
            type="button"
            aria-label={`Switch theme (current ${theme})`}
            onClick={() => appActions.updatePrefs({ theme: theme === "light" ? "dark" : "light" })}
            className="flex h-8 w-8 items-center justify-center rounded-pill border border-line bg-surface-2 text-ink-muted hover:text-ink"
          >
            {theme === "light" ? (
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}

const STEPS = [
  { id: "jd", label: "1. Job description" },
  { id: "requirements", label: "2. Requirements" },
  { id: "resumes", label: "3. Resumes" },
  { id: "shortlist", label: "4. Shortlist" },
  { id: "decide", label: "5. Decide and export" },
  { id: "runs", label: "Runs" },
] as const;

export function WorkflowShell({
  jobId,
  roleTitle,
  candidateCount,
  activeStep,
  blind,
  onBlindChange,
  onDeleteJob,
  deleting = false,
  children,
}: {
  jobId: number;
  roleTitle: string;
  candidateCount: number;
  activeStep: string;
  blind: boolean;
  onBlindChange: (nextBlind: boolean) => void;
  onDeleteJob: () => void;
  deleting?: boolean;
  children: React.ReactNode;
}) {
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-canvas">
      <div className="border-b border-line bg-surface-1">
        <div className="mx-auto max-w-[1440px] space-y-4 px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <nav
                aria-label="Breadcrumb"
                className="flex items-center gap-1.5 text-xs text-ink-muted"
              >
                <Link to="/app" className="hover:text-ink">
                  Jobs
                </Link>
                <ChevronRight className="h-3 w-3" aria-hidden="true" />
                <span className="font-medium text-ink">{roleTitle}</span>
              </nav>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="font-display text-xl font-semibold text-ink">{roleTitle}</h1>
                <span className="rounded-pill border border-line bg-surface-2 px-2.5 py-0.5 text-xs tabular-nums text-ink-muted">
                  {candidateCount} {candidateCount === 1 ? "candidate" : "candidates"}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <BlindToggle blind={blind} onChange={onBlindChange} />
              <MotionButton
                type="button"
                variant="danger"
                size="sm"
                onClick={() => setDeleteConfirm(true)}
                hover="none"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Delete job
              </MotionButton>
            </div>
          </div>

          <nav aria-label="Job workflow steps" className="flex flex-wrap items-center gap-1.5">
            {STEPS.map((s) => {
              const isCurrent = activeStep === s.id;
              return (
                <Link
                  key={s.id}
                  to={`/app/jobs/${jobId}/${s.id}`}
                  aria-current={isCurrent ? "page" : undefined}
                  className={`rounded-pill border px-3 py-1.5 text-xs font-medium transition-colors ${
                    isCurrent
                      ? "border-accent/50 bg-accent/15 text-ink"
                      : "border-line bg-surface-2/60 text-ink-muted hover:border-line-strong hover:text-ink"
                  }`}
                >
                  {s.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">{children}</main>

      <Dialog
        open={deleteConfirm}
        onClose={() => setDeleteConfirm(false)}
        title="Delete this job and all its candidates?"
        description="This permanently removes the job description, parsed resumes, screening runs, scores, and recruiter notes from the database."
      >
        <div className="flex justify-end gap-2">
          <MotionButton
            type="button"
            variant="app-secondary"
            size="sm"
            onClick={() => setDeleteConfirm(false)}
          >
            Cancel
          </MotionButton>
          <MotionButton
            type="button"
            variant="danger"
            size="sm"
            loading={deleting}
            onClick={() => {
              setDeleteConfirm(false);
              onDeleteJob();
            }}
          >
            Delete permanently
          </MotionButton>
        </div>
      </Dialog>
    </div>
  );
}

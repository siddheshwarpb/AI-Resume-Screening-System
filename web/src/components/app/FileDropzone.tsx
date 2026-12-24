import { useId, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Loader2,
  ShieldCheck,
  UploadCloud,
  X,
  XCircle,
} from "lucide-react";

import { appActions, useAppStore } from "../../store/appStore";
import { runJobUpload } from "../../store/uploadManager";
import { MotionButton } from "../ui/MotionButton";

const ACCEPTED_EXTS = [".pdf", ".docx", ".txt", ".zip"];

export function FileDropzone({
  jobId,
  maxFileSizeMb,
  maxBatchFiles,
  onUploaded,
  onRunScreening,
  screeningPending = false,
}: {
  jobId: number;
  maxFileSizeMb: number;
  maxBatchFiles: number;
  onUploaded: () => void;
  onRunScreening: () => void;
  screeningPending?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const [dragging, setDragging] = useState(false);
  const [clientWarning, setClientWarning] = useState<string | null>(null);
  const uploadState = useAppStore((s) => s.uploadsByJob[jobId]);

  const handleFiles = (rawList: FileList | null) => {
    if (!rawList || rawList.length === 0) return;
    setClientWarning(null);

    const list = Array.from(rawList);
    if (list.length > maxBatchFiles) {
      setClientWarning(
        `Too many files selected (${list.length}). The server limit is ${maxBatchFiles} files per batch.`,
      );
      return;
    }

    const maxBytes = maxFileSizeMb * 1024 * 1024;
    const valid: File[] = [];
    const rejected: string[] = [];

    for (const file of list) {
      const lower = file.name.toLowerCase();
      const okExt = ACCEPTED_EXTS.some((ext) => lower.endsWith(ext));
      if (!okExt) {
        rejected.push(`${file.name} (unsupported extension)`);
      } else if (file.size > maxBytes) {
        rejected.push(`${file.name} (exceeds ${maxFileSizeMb} MB limit)`);
      } else if (file.size === 0) {
        rejected.push(`${file.name} (empty file)`);
      } else {
        valid.push(file);
      }
    }

    if (rejected.length > 0) {
      setClientWarning(`Skipped: ${rejected.join(", ")}.`);
    }
    if (valid.length > 0) {
      void runJobUpload(jobId, valid, { maxFileSizeMb, maxBatchFiles }, onUploaded);
    }
  };

  const report = uploadState?.report;

  return (
    <div className="space-y-5">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`rounded-panel border-2 border-dashed p-8 text-center transition-colors ${
          dragging
            ? "border-accent bg-accent/10"
            : "border-line-strong bg-surface-1 hover:border-ink-muted"
        }`}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          multiple
          accept={ACCEPTED_EXTS.join(",")}
          disabled={uploadState?.active}
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
          className="sr-only"
        />
        <UploadCloud className="mx-auto h-8 w-8 text-ink-muted" aria-hidden="true" />
        <p className="mt-3 font-display text-base font-medium text-ink">
          Drop resumes here or select files
        </p>
        <p className="mt-1 text-xs text-ink-muted">
          PDF, DOCX, TXT, or ZIP archive · up to {maxBatchFiles} files per batch · max{" "}
          {maxFileSizeMb} MB each
        </p>
        <div className="mt-4 flex justify-center">
          <MotionButton
            type="button"
            variant="app-primary"
            icon="upload"
            disabled={uploadState?.active}
            loading={uploadState?.active}
            onClick={() => inputRef.current?.click()}
          >
            {uploadState?.active ? "Uploading & extracting..." : "Choose files"}
          </MotionButton>
        </div>
      </div>

      {clientWarning && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-panel border border-tier-potential/40 bg-tier-potential/10 px-4 py-3 text-xs text-ink"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-tier-potential"
            aria-hidden="true"
          />
          <span>{clientWarning}</span>
        </div>
      )}

      {uploadState?.error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-panel border border-danger/35 bg-danger/10 px-4 py-3 text-sm text-ink"
        >
          <span>{uploadState.error}</span>
          <button
            type="button"
            aria-label="Dismiss upload error"
            onClick={() => appActions.setJobUpload(jobId, undefined)}
            className="text-ink-muted hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {uploadState && uploadState.files.length > 0 && (
        <div
          aria-live="polite"
          className="rounded-panel border border-line bg-surface-1 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium uppercase tracking-wider text-ink-muted">
              Upload queue ({uploadState.files.length})
            </h3>
            {uploadState.active && (
              <span className="inline-flex items-center gap-1.5 text-xs text-accent">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Extracting candidate profiles… this can take a few seconds per file
              </span>
            )}
          </div>
          <ul className="divide-y divide-line">
            {uploadState.files.map((item, idx) => (
              <li
                key={`${item.name}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
              >
                <span className="inline-flex items-center gap-2 font-medium text-ink">
                  <FileText className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                  {item.name}
                </span>
                <span className="text-ink-muted">
                  {item.stage === "uploading" && "Uploading…"}
                  {item.stage === "reading" && "Parsing & sanitizing…"}
                  {item.stage === "extracting" && "Extracting structured profile…"}
                  {item.stage === "done" && (
                    <span className="inline-flex items-center gap-1 text-tier-strong">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Processed
                    </span>
                  )}
                  {item.stage === "failed" && (
                    <span className="inline-flex items-center gap-1 text-danger">
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />{" "}
                      {item.detail || "Failed"}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {report && (
        <div
          aria-live="polite"
          className="rounded-panel border border-line-strong bg-surface-1 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-ink">Upload report</h3>
              <p className="mt-0.5 text-xs text-ink-muted">
                Summary of files inspected in your latest batch.
              </p>
            </div>
            <button
              type="button"
              aria-label="Dismiss upload report"
              onClick={() => appActions.setJobUpload(jobId, undefined)}
              className="rounded-pill border border-line px-2.5 py-1 text-xs text-ink-muted hover:text-ink"
            >
              Dismiss
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-control border border-line bg-surface-2 px-3 py-2">
              <p className="text-[11px] text-ink-muted">Files found</p>
              <p className="mt-0.5 font-display text-lg font-semibold tabular-nums text-ink">
                {report.files_found}
              </p>
            </div>
            <div className="rounded-control border border-line bg-surface-2 px-3 py-2">
              <p className="text-[11px] text-ink-muted">Added</p>
              <p className="mt-0.5 font-display text-lg font-semibold tabular-nums text-tier-strong">
                {report.added}
              </p>
            </div>
            <div className="rounded-control border border-line bg-surface-2 px-3 py-2">
              <p className="text-[11px] text-ink-muted">Duplicates skipped</p>
              <p className="mt-0.5 font-display text-lg font-semibold tabular-nums text-ink">
                {report.duplicates}
              </p>
            </div>
            <div className="rounded-control border border-line bg-surface-2 px-3 py-2">
              <p className="text-[11px] text-ink-muted">Failed</p>
              <p className="mt-0.5 font-display text-lg font-semibold tabular-nums text-danger">
                {report.failed.length}
              </p>
            </div>
          </div>

          {report.injections_stripped > 0 && (
            <p className="inline-flex items-center gap-2 rounded-control border border-tier-potential/35 bg-tier-potential/10 px-3 py-2 text-xs text-ink">
              <ShieldCheck className="h-4 w-4 shrink-0 text-tier-potential" aria-hidden="true" />
              <span>
                Instructions removed from {report.injections_stripped}{" "}
                {report.injections_stripped === 1 ? "resume" : "resumes"} during sanitization.
              </span>
            </p>
          )}

          {report.failed.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-danger">Files that could not be processed:</p>
              <ul className="space-y-1 text-xs text-ink-muted">
                {report.failed.map((f) => (
                  <li key={`${f.filename}-${f.reason}`}>
                    <span className="font-medium text-ink">{f.filename}:</span> {f.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className="text-xs text-ink-muted">
              Next step: score uploaded resumes against the job requirements.
            </p>
            <MotionButton
              type="button"
              variant="app-primary"
              icon="arrow"
              loading={screeningPending}
              onClick={onRunScreening}
            >
              Run screening
            </MotionButton>
          </div>
        </div>
      )}
    </div>
  );
}

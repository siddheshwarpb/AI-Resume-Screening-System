import { api, ApiError } from "../api/client";
import { appActions, type UploadFileStage } from "../store/appStore";

export async function runJobUpload(
  jobId: number,
  files: File[],
  limits: { maxFileSizeMb: number; maxBatchFiles: number },
  onComplete?: () => void,
): Promise<void> {
  if (files.length === 0) return;

  const initialFiles = files.map((f) => ({
    name: f.name,
    stage: "uploading" as UploadFileStage,
  }));

  appActions.setJobUpload(jobId, {
    jobId,
    active: true,
    files: initialFiles,
  });

  // Honest staged progress indication while the server parses and runs Gemini extraction.
  const readingTimer = window.setTimeout(() => {
    appActions.setJobUpload(jobId, {
      jobId,
      active: true,
      files: files.map((f) => ({ name: f.name, stage: "reading" })),
    });
  }, 450);

  const extractingTimer = window.setTimeout(() => {
    appActions.setJobUpload(jobId, {
      jobId,
      active: true,
      files: files.map((f) => ({ name: f.name, stage: "extracting" })),
    });
  }, 1300);

  try {
    const report = await api.uploadResumes(jobId, files, {
      maxFileSizeMb: limits.maxFileSizeMb,
      maxBatchFiles: limits.maxBatchFiles,
      jobId,
    });
    window.clearTimeout(readingTimer);
    window.clearTimeout(extractingTimer);

    const failedList = report.failed ?? [];
    const failedMap = new Map(failedList.map((f) => [f.filename, f.reason]));
    appActions.setJobUpload(jobId, {
      jobId,
      active: false,
      files: files.map((f) => {
        const failReason = failedMap.get(f.name);
        if (failReason) {
          return { name: f.name, stage: "failed", detail: failReason };
        }
        return { name: f.name, stage: "done" };
      }),
      report: { ...report, failed: failedList },
    });
    onComplete?.();
  } catch (err) {
    window.clearTimeout(readingTimer);
    window.clearTimeout(extractingTimer);
    const msg =
      err instanceof ApiError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Upload failed.";
    appActions.setJobUpload(jobId, {
      jobId,
      active: false,
      files: files.map((f) => ({ name: f.name, stage: "failed", detail: msg })),
      error: msg,
    });
  }
}

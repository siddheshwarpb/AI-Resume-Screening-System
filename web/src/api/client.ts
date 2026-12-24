import { getAppState } from "../store/appStore";
import { ApiError, mapHttpError, mapNetworkError } from "./errors";
import type { components } from "./schema";

export type Schema<K extends keyof components["schemas"]> = components["schemas"][K];

export type JobSummary = Schema<"JobSummary">;
export type JobsListOut = Schema<"JobsListOut">;
export type JobOut = Schema<"JobOut">;
export type JobDetailOut = Schema<"JobDetailOut">;
export type JobRequirements = Schema<"JobRequirements">;
export type JobCreate = Schema<"JobCreate">;
export type SkillRequirement = Schema<"SkillRequirement">;
export type ScoringWeights = Schema<"ScoringWeights">;
export type KnockoutRule = Schema<"KnockoutRule">;
export type KnockoutType = Schema<"KnockoutType">;
export type DegreeLevel = Schema<"DegreeLevel">;
export type SeniorityLevel = Schema<"SeniorityLevel">;
export type FitTier = Schema<"FitTier">;
export type MatchBreakdown = Schema<"MatchBreakdown">;
export type EvidenceSnippet = Schema<"EvidenceSnippet">;
export type ContactInfo = Schema<"ContactInfo">;
export type RankingRow = Schema<"RankingRow">;
export type RankingsOut = Schema<"RankingsOut">;
export type ScreeningRunOut = Schema<"ScreeningRunOut">;
export type ScreenRequest = Schema<"ScreenRequest">;
export type UploadReport = Schema<"UploadReport">;
export type FailedFile = Schema<"FailedFile">;
export type StatusOut = Schema<"StatusOut">;
export type StatusUpdate = Schema<"StatusUpdate">;
export type NoteOut = Schema<"NoteOut">;
export type NoteCreate = Schema<"NoteCreate">;
export type LimitsOut = Schema<"LimitsOut">;

export interface HealthOut {
  status: string;
}

export interface ApiClientContext {
  baseUrl?: string;
  apiKey?: string;
  maxFileSizeMb?: number;
  maxBatchFiles?: number;
  jobId?: number;
}

function joinUrl(base: string, path: string): string {
  const b = base.replace(/\/+$/, "");
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${b}${p}`;
}

async function parseErrorBody(res: Response): Promise<unknown> {
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    try {
      return await res.json();
    } catch {
      return null;
    }
  }
  try {
    const txt = await res.text();
    return txt ? { detail: txt } : null;
  } catch {
    return null;
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  ctx: ApiClientContext = {},
): Promise<T> {
  const state = getAppState();
  const baseUrl = ctx.baseUrl ?? state.prefs.apiBaseUrl;
  const apiKey = ctx.apiKey ?? state.apiKey;
  const headers = new Headers(init.headers);

  if (apiKey) {
    headers.set("X-API-Key", apiKey);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let res: Response;
  try {
    res = await fetch(joinUrl(baseUrl, path), { ...init, headers });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw mapNetworkError(baseUrl);
  }

  if (!res.ok) {
    const body = await parseErrorBody(res);
    throw mapHttpError(res.status, body, {
      baseUrl,
      maxFileSizeMb: ctx.maxFileSizeMb,
      maxBatchFiles: ctx.maxBatchFiles,
      jobId: ctx.jobId,
    });
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}

export const api = {
  health(ctx?: ApiClientContext): Promise<HealthOut> {
    return request<HealthOut>("/health", { method: "GET" }, ctx);
  },

  limits(ctx?: ApiClientContext): Promise<LimitsOut> {
    return request<LimitsOut>("/limits", { method: "GET" }, ctx);
  },

  listJobs(limit = 20, offset = 0, ctx?: ApiClientContext): Promise<JobsListOut> {
    const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    return request<JobsListOut>(`/jobs?${qs.toString()}`, { method: "GET" }, ctx);
  },

  createJob(payload: JobCreate, ctx?: ApiClientContext): Promise<JobOut> {
    return request<JobOut>(
      "/jobs",
      { method: "POST", body: JSON.stringify(payload) },
      ctx,
    );
  },

  getJob(jobId: number, ctx?: ApiClientContext): Promise<JobDetailOut> {
    return request<JobDetailOut>(`/jobs/${jobId}`, { method: "GET" }, { ...ctx, jobId });
  },

  deleteJob(jobId: number, ctx?: ApiClientContext): Promise<void> {
    return request<void>(`/jobs/${jobId}`, { method: "DELETE" }, { ...ctx, jobId });
  },

  listRuns(jobId: number, ctx?: ApiClientContext): Promise<ScreeningRunOut[]> {
    return request<ScreeningRunOut[]>(`/jobs/${jobId}/runs`, { method: "GET" }, { ...ctx, jobId });
  },

  uploadResumes(jobId: number, files: File[], ctx?: ApiClientContext): Promise<UploadReport> {
    const form = new FormData();
    for (const file of files) {
      form.append("files", file);
    }
    return request<UploadReport>(
      `/jobs/${jobId}/resumes`,
      { method: "POST", body: form },
      { ...ctx, jobId },
    );
  },

  screenJob(
    jobId: number,
    payload: ScreenRequest = {},
    blind = true,
    ctx?: ApiClientContext,
  ): Promise<RankingsOut> {
    const qs = new URLSearchParams({ blind: String(blind) });
    return request<RankingsOut>(
      `/jobs/${jobId}/screen?${qs.toString()}`,
      { method: "POST", body: JSON.stringify(payload) },
      { ...ctx, jobId },
    );
  },

  getRankings(
    jobId: number,
    options: { blind?: boolean; runId?: number | null } = {},
    ctx?: ApiClientContext,
  ): Promise<RankingsOut> {
    const blind = options.blind ?? true;
    const qs = new URLSearchParams({ blind: String(blind) });
    if (options.runId !== undefined && options.runId !== null) {
      qs.set("run_id", String(options.runId));
    }
    return request<RankingsOut>(
      `/jobs/${jobId}/rankings?${qs.toString()}`,
      { method: "GET" },
      { ...ctx, jobId },
    );
  },

  async downloadRankingsCsv(
    jobId: number,
    options: { blind?: boolean; runId?: number | null } = {},
    ctx?: ApiClientContext,
  ): Promise<{ blob: Blob; filename: string }> {
    const blind = options.blind ?? true;
    const qs = new URLSearchParams({ blind: String(blind) });
    if (options.runId !== undefined && options.runId !== null) {
      qs.set("run_id", String(options.runId));
    }
    const state = getAppState();
    const baseUrl = ctx?.baseUrl ?? state.prefs.apiBaseUrl;
    const apiKey = ctx?.apiKey ?? state.apiKey;
    const headers = new Headers();
    if (apiKey) headers.set("X-API-Key", apiKey);

    let res: Response;
    try {
      res = await fetch(joinUrl(baseUrl, `/jobs/${jobId}/rankings.csv?${qs.toString()}`), {
        method: "GET",
        headers,
      });
    } catch {
      throw mapNetworkError(baseUrl);
    }

    if (!res.ok) {
      const body = await parseErrorBody(res);
      throw mapHttpError(res.status, body, { baseUrl, jobId });
    }

    const disp = res.headers.get("content-disposition") || "";
    const m = /filename="([^"]+)"/.exec(disp);
    const filename = m?.[1] || `job_${jobId}_rankings.csv`;
    const blob = await res.blob();
    return { blob, filename };
  },

  updateCandidateStatus(
    candidateId: number,
    status: StatusUpdate["status"],
    ctx?: ApiClientContext,
  ): Promise<StatusOut> {
    return request<StatusOut>(
      `/candidates/${candidateId}/status`,
      { method: "PATCH", body: JSON.stringify({ status }) },
      ctx,
    );
  },

  deleteCandidate(candidateId: number, ctx?: ApiClientContext): Promise<void> {
    return request<void>(`/candidates/${candidateId}`, { method: "DELETE" }, ctx);
  },

  listNotes(candidateId: number, ctx?: ApiClientContext): Promise<NoteOut[]> {
    return request<NoteOut[]>(`/candidates/${candidateId}/notes`, { method: "GET" }, ctx);
  },

  addNote(candidateId: number, payload: NoteCreate, ctx?: ApiClientContext): Promise<NoteOut> {
    return request<NoteOut>(
      `/candidates/${candidateId}/notes`,
      { method: "POST", body: JSON.stringify(payload) },
      ctx,
    );
  },
};

export { ApiError };

export class ApiError extends Error {
  status: number;
  code:
    | "network"
    | "unauthorized"
    | "not_found"
    | "conflict"
    | "payload_too_large"
    | "validation"
    | "bad_gateway"
    | "unknown";
  actionLabel?: string;
  actionTo?: string;
  fieldErrors?: string[];

  constructor(opts: {
    status: number;
    code: ApiError["code"];
    message: string;
    actionLabel?: string;
    actionTo?: string;
    fieldErrors?: string[];
  }) {
    super(opts.message);
    this.name = "ApiError";
    this.status = opts.status;
    this.code = opts.code;
    this.actionLabel = opts.actionLabel;
    this.actionTo = opts.actionTo;
    this.fieldErrors = opts.fieldErrors;
  }
}

export function extractDetailMessage(body: unknown): { detail: string; fields: string[] } {
  if (!body || typeof body !== "object") return { detail: "", fields: [] };
  const rec = body as Record<string, unknown>;
  if (typeof rec.detail === "string") {
    return { detail: rec.detail, fields: [] };
  }
  if (Array.isArray(rec.detail)) {
    const fields = rec.detail
      .map((item) => {
        if (!item || typeof item !== "object") return "";
        const entry = item as Record<string, unknown>;
        const msg = typeof entry.msg === "string" ? entry.msg : "";
        const loc = Array.isArray(entry.loc) ? entry.loc.slice(1).join(".") : "";
        return loc ? `${loc}: ${msg}` : msg;
      })
      .filter(Boolean);
    return { detail: fields[0] || "Check the highlighted fields.", fields };
  }
  return { detail: "", fields: [] };
}

export function mapHttpError(
  status: number,
  body: unknown,
  ctx: { baseUrl: string; maxFileSizeMb?: number; maxBatchFiles?: number; jobId?: number },
): ApiError {
  const { detail, fields } = extractDetailMessage(body);

  if (status === 401) {
    return new ApiError({
      status,
      code: "unauthorized",
      message: "The API key is missing or wrong. Open Settings and enter it.",
      actionLabel: "Open Settings",
      actionTo: "/app/settings",
    });
  }
  if (status === 404) {
    return new ApiError({
      status,
      code: "not_found",
      message: "That job or candidate no longer exists.",
      actionLabel: "Back to jobs",
      actionTo: "/app",
    });
  }
  if (status === 409) {
    return new ApiError({
      status,
      code: "conflict",
      message: "This job has no resumes yet. Upload resumes first.",
      actionLabel: "Go to Resumes",
      actionTo: ctx.jobId ? `/app/jobs/${ctx.jobId}/resumes` : "/app",
    });
  }
  if (status === 413) {
    const tooMany = detail.toLowerCase().includes("many");
    const msg = tooMany
      ? `Too many files: the limit is ${ctx.maxBatchFiles ?? 50}.`
      : `That file is larger than the limit of ${ctx.maxFileSizeMb ?? 10} MB.`;
    return new ApiError({ status, code: "payload_too_large", message: msg });
  }
  if (status === 422) {
    return new ApiError({
      status,
      code: "validation",
      message: fields.length
        ? fields.join(" ")
        : detail || "Please check the input fields and try again.",
      fieldErrors: fields,
    });
  }
  if (status === 502) {
    return new ApiError({
      status,
      code: "bad_gateway",
      message:
        "The language-model service failed while reading the job description. Try again in a moment.",
    });
  }
  return new ApiError({
    status,
    code: "unknown",
    message: detail || `Request failed with status ${status}.`,
  });
}

export function mapNetworkError(baseUrl: string): ApiError {
  return new ApiError({
    status: 0,
    code: "network",
    message: `Can't reach the server at ${baseUrl}. Check that the API is running.`,
  });
}

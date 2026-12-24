import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { appActions } from "../store/appStore";
import { ApiError, api } from "./client";

const BASE = "http://mock.api";

const server = setupServer(http.get(`${BASE}/health`, () => HttpResponse.json({ status: "ok" })));

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

beforeEach(() => {
  appActions.clearAllLocalData();
  appActions.updatePrefs({ apiBaseUrl: BASE });
});

describe("api client error mapping", () => {
  it("maps network failure cleanly with Retry-friendly message", async () => {
    server.use(http.get(`${BASE}/health`, () => HttpResponse.error()));
    await expect(api.health()).rejects.toMatchObject({
      name: "ApiError",
      status: 0,
      code: "network",
      message: `Can't reach the server at ${BASE}. Check that the API is running.`,
    });
  });

  it("maps 401 unauthorized and links to Settings", async () => {
    server.use(
      http.get(`${BASE}/jobs`, () =>
        HttpResponse.json({ detail: "Invalid or missing API key" }, { status: 401 }),
      ),
    );
    await expect(api.listJobs()).rejects.toMatchObject({
      status: 401,
      code: "unauthorized",
      actionLabel: "Open Settings",
      actionTo: "/app/settings",
    });
  });

  it("maps 404 not found", async () => {
    server.use(
      http.get(`${BASE}/jobs/999`, () =>
        HttpResponse.json({ detail: "Job not found" }, { status: 404 }),
      ),
    );
    await expect(api.getJob(999)).rejects.toMatchObject({
      status: 404,
      code: "not_found",
      message: "That job or candidate no longer exists.",
    });
  });

  it("maps 409 conflict on empty screen with job upload CTA", async () => {
    server.use(
      http.post(`${BASE}/jobs/7/screen`, () =>
        HttpResponse.json({ detail: "No resumes uploaded for this job yet." }, { status: 409 }),
      ),
    );
    await expect(api.screenJob(7)).rejects.toMatchObject({
      status: 409,
      code: "conflict",
      actionTo: "/app/jobs/7/resumes",
    });
  });

  it("maps 413 payload too large for file size vs batch count using limits context", async () => {
    server.use(
      http.post(`${BASE}/jobs/7/resumes`, () =>
        HttpResponse.json({ detail: "File exceeds 10 MB limit" }, { status: 413 }),
      ),
    );
    await expect(
      api.uploadResumes(7, [new File(["hello"], "a.pdf")], { maxFileSizeMb: 12 }),
    ).rejects.toMatchObject({
      status: 413,
      code: "payload_too_large",
      message: "That file is larger than the limit of 12 MB.",
    });

    server.use(
      http.post(`${BASE}/jobs/7/resumes`, () =>
        HttpResponse.json({ detail: "Too many files uploaded" }, { status: 413 }),
      ),
    );
    await expect(
      api.uploadResumes(7, [new File(["hello"], "a.pdf")], { maxBatchFiles: 25 }),
    ).rejects.toMatchObject({
      status: 413,
      code: "payload_too_large",
      message: "Too many files: the limit is 25.",
    });
  });

  it("maps 422 FastAPI validation list to field errors", async () => {
    server.use(
      http.post(`${BASE}/jobs`, () =>
        HttpResponse.json(
          {
            detail: [
              {
                loc: ["body", "jd_text"],
                msg: "String should have at least 20 characters",
                type: "string_too_short",
              },
            ],
          },
          { status: 422 },
        ),
      ),
    );
    try {
      await api.createJob({ jd_text: "short" });
      throw new Error("Expected rejection");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.status).toBe(422);
      expect(apiErr.code).toBe("validation");
      expect(apiErr.fieldErrors).toEqual(["jd_text: String should have at least 20 characters"]);
    }
  });

  it("maps 502 bad gateway on LLM failure", async () => {
    server.use(
      http.post(`${BASE}/jobs`, () =>
        HttpResponse.json({ detail: "Gemini unavailable" }, { status: 502 }),
      ),
    );
    await expect(
      api.createJob({ jd_text: "A valid job description over 20 chars." }),
    ).rejects.toMatchObject({
      status: 502,
      code: "bad_gateway",
      message:
        "The language-model service failed while reading the job description. Try again in a moment.",
    });
  });
});

describe("api client request behavior", () => {
  it("injects X-API-Key header and defaults getRankings to blind=true", async () => {
    appActions.setApiKey("secret-test-key");
    let capturedKey: string | null = null;
    let capturedBlind: string | null = null;

    server.use(
      http.get(`${BASE}/jobs/3/rankings`, ({ request }) => {
        capturedKey = request.headers.get("X-API-Key");
        capturedBlind = new URL(request.url).searchParams.get("blind");
        return HttpResponse.json({
          run_id: 1,
          job_id: 3,
          created_at: "2026-12-24T00:00:00Z",
          blind: true,
          rankings: [],
        });
      }),
    );

    const out = await api.getRankings(3);
    expect(capturedKey).toBe("secret-test-key");
    expect(capturedBlind).toBe("true");
    expect(out.blind).toBe(true);
  });

  it("downloads CSV respecting filename header", async () => {
    server.use(
      http.get(
        `${BASE}/jobs/4/rankings.csv`,
        () =>
          new HttpResponse("rank,label\n1,Candidate #1\n", {
            status: 200,
            headers: {
              "Content-Type": "text/csv",
              "Content-Disposition": 'attachment; filename="job_4_blind.csv"',
            },
          }),
      ),
    );
    const { blob, filename } = await api.downloadRankingsCsv(4, { blind: true });
    expect(filename).toBe("job_4_blind.csv");
    expect(blob.size).toBeGreaterThan(0);
  });
});

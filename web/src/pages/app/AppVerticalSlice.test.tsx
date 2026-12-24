import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import App from "../../App";
import { ToastProvider } from "../../components/ui/Overlays";
import { MotionProvider } from "../../motion/MotionProvider";
import { appActions } from "../../store/appStore";

const BASE = "http://mock.api";

const MOCK_JOB_DETAIL = {
  id: 1,
  role_title: "Senior Backend Engineer",
  jd_text:
    "Senior Backend Engineer needing Python, FastAPI, PostgreSQL, Docker, and 5+ years experience.",
  candidate_count: 1,
  created_at: "2026-12-24T00:00:00Z",
  requirements: {
    role_title: "Senior Backend Engineer",
    seniority_level: "senior",
    must_have_skills: [
      { name: "Python", canonical_name: "python" },
      { name: "FastAPI", canonical_name: "fastapi" },
    ],
    nice_to_have_skills: [{ name: "Redis", canonical_name: "redis" }],
    min_years_experience: 5,
    required_education: "bachelors",
    key_responsibilities: ["Design REST APIs"],
    domain_keywords: ["Payments"],
    weights: { w1: 0.35, w2: 0.25, w3: 0.1, w4: 0.2, w5: 0.1 },
    knockout_rules: [],
  },
};

const MOCK_ROW_BLIND = {
  rank: 1,
  candidate_id: 11,
  label: "Candidate #A11",
  total_score: 84.5,
  fit_tier: "Strong Match",
  breakdown: {
    s_skills: 90,
    s_semantic: 80,
    s_lexical: 75,
    s_experience: 85,
    s_education: 100,
    semantic_available: true,
    matched_skills: ["python", "fastapi"],
    missing_skills: [],
    knockout_flags: [],
  },
  status: "New",
  total_experience_years: 6.5,
  summary: "Strong backend engineer with FastAPI experience.",
  gaps: [],
  interview_questions: ["Tell us about FastAPI scaling?"],
  evidence: [
    {
      requirement: "FastAPI",
      quote: "Built payment APIs in FastAPI.",
      section: "experience",
      supports_requirement: true,
    },
  ],
  contact: null,
  filename: null,
};

const MOCK_ROW_UNBLIND = {
  ...MOCK_ROW_BLIND,
  label: "Candidate #A11",
  contact: {
    full_name: "Priya Sharma",
    email: "priya@example.com",
    phone: "555-0100",
    location: "Bengaluru",
    links: [],
  },
  filename: "priya.pdf",
};

const server = setupServer(
  http.get(`${BASE}/health`, () => HttpResponse.json({ status: "ok" })),
  http.get(`${BASE}/limits`, () =>
    HttpResponse.json({ max_file_size_mb: 10, max_batch_files: 50 }),
  ),
  http.get(`${BASE}/jobs`, () => HttpResponse.json({ total: 0, jobs: [] })),
  http.get(`${BASE}/jobs/1`, () => HttpResponse.json(MOCK_JOB_DETAIL)),
  http.get(`${BASE}/jobs/1/runs`, () => HttpResponse.json([])),
  http.get(`${BASE}/jobs/1/rankings`, ({ request }) => {
    const blind = new URL(request.url).searchParams.get("blind") !== "false";
    return HttpResponse.json({
      run_id: 5,
      job_id: 1,
      created_at: "2026-12-24T00:00:00Z",
      blind,
      weights: { w1: 0.35, w2: 0.25, w3: 0.1, w4: 0.2, w5: 0.1 },
      knockout_rules: [],
      rankings: [blind ? MOCK_ROW_BLIND : MOCK_ROW_UNBLIND],
    });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

beforeEach(() => {
  appActions.clearAllLocalData();
  appActions.updatePrefs({ apiBaseUrl: BASE });
});

function renderAt(path: string) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <MotionProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </MotionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Vertical slice workflow (Steps 1-4)", () => {
  it("renders empty Jobs home state and allows creating a job with validation", async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${BASE}/jobs`, () =>
        HttpResponse.json(
          {
            id: 1,
            role_title: MOCK_JOB_DETAIL.role_title,
            requirements: MOCK_JOB_DETAIL.requirements,
          },
          { status: 201 },
        ),
      ),
    );

    renderAt("/app");
    expect(await screen.findByText("Create your first job")).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: /New job/i })[0]!);
    expect(await screen.findByText("1. Paste the job description")).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Job description/i), "Too short");
    await user.click(screen.getByRole("button", { name: /Create job/i }));
    expect(await screen.findByText(/at least 20 characters/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Load sample JD/i }));
    await user.click(screen.getByRole("button", { name: /Create job/i }));

    expect(await screen.findByText("2. Extracted job requirements")).toBeInTheDocument();
  });

  it("uploads resumes, displays injection count & failed files, and runs screening", async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${BASE}/jobs/1/resumes`, () =>
        HttpResponse.json({
          files_found: 2,
          added: 1,
          duplicates: 0,
          injections_stripped: 1,
          failed: [{ filename: "corrupt.pdf", reason: "Could not read PDF." }],
        }),
      ),
      http.post(`${BASE}/jobs/1/screen`, () =>
        HttpResponse.json({
          run_id: 5,
          job_id: 1,
          created_at: "2026-12-24T00:00:00Z",
          blind: true,
          weights: { w1: 0.35, w2: 0.25, w3: 0.1, w4: 0.2, w5: 0.1 },
          knockout_rules: [],
          rankings: [MOCK_ROW_BLIND],
        }),
      ),
    );

    const { container } = renderAt("/app/jobs/1/resumes");
    expect(await screen.findByText("3. Upload resumes")).toBeInTheDocument();

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const f1 = new File(["pdf bytes"], "priya.pdf", { type: "application/pdf" });
    const f2 = new File(["bad bytes"], "corrupt.pdf", { type: "application/pdf" });
    await user.upload(fileInput, [f1, f2]);

    expect(await screen.findByText("Upload report")).toBeInTheDocument();
    expect(screen.getByText(/Instructions removed from 1 resume/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Could not read PDF\./i).length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole("button", { name: /Run screening/i }));
    expect((await screen.findAllByText("Candidate #A11")).length).toBeGreaterThanOrEqual(1);
  });

  it("enforces Blind Mode by default, reveals names after confirm dialog, and rolls back failed status updates", async () => {
    const user = userEvent.setup();
    server.use(
      http.patch(`${BASE}/candidates/11/status`, () =>
        HttpResponse.json({ detail: "Server error" }, { status: 500 }),
      ),
    );

    renderAt("/app/jobs/1/shortlist");
    expect((await screen.findAllByText("Candidate #A11")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Blind ON")).toBeInTheDocument();

    // Test status rollback on error
    const select = screen.getAllByLabelText("Status for Candidate #A11")[0] as HTMLSelectElement;
    await user.selectOptions(select, "Shortlisted");
    await waitFor(() => {
      expect(select.value).toBe("New");
    });

    // Reveal names via confirm dialog
    await user.click(screen.getByRole("button", { name: /Reveal names/i }));
    expect(await screen.findByText(/Turn off Blind Screening\?/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Show identities/i }));
    expect((await screen.findAllByText("Priya Sharma")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Identities shown")).toBeInTheDocument();
  });
});

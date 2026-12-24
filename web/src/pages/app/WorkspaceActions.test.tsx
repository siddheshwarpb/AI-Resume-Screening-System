import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import App from "../../App";
import { ToastProvider } from "../../components/ui/Overlays";
import { MotionProvider } from "../../motion/MotionProvider";
import { appActions } from "../../store/appStore";

const BASE = "http://mock.api";

const JOB_DETAIL = {
  id: 1,
  role_title: "Senior Backend Engineer",
  jd_text: "Senior Backend Engineer requiring Python and PostgreSQL.",
  candidate_count: 2,
  created_at: "2026-12-24T00:00:00Z",
  requirements: {
    role_title: "Senior Backend Engineer",
    seniority_level: "senior",
    must_have_skills: [{ name: "Python", canonical_name: "python" }],
    nice_to_have_skills: [],
    min_years_experience: 5,
    required_education: "bachelors",
    key_responsibilities: [],
    domain_keywords: [],
    weights: { w1: 0.35, w2: 0.25, w3: 0.1, w4: 0.2, w5: 0.1 },
    knockout_rules: [
      {
        rule_type: "min_years",
        value: "5",
        description: "Minimum 5 years required",
        enabled: true,
      },
    ],
  },
};

const ROW_11 = {
  rank: 1,
  candidate_id: 11,
  label: "Candidate #A11",
  total_score: 86.0,
  fit_tier: "Strong Match",
  breakdown: {
    s_skills: 92,
    s_semantic: 82,
    s_lexical: 78,
    s_experience: 88,
    s_education: 100,
    semantic_available: true,
    matched_skills: ["python"],
    missing_skills: ["kafka"],
    knockout_flags: [],
  },
  status: "Shortlisted",
  total_experience_years: 7.0,
  summary: "Strong Python backend experience.",
  gaps: ["No Kafka production experience listed."],
  interview_questions: ["How did you handle high-throughput queues without Kafka?"],
  evidence: [
    {
      requirement: "python",
      quote: "Led migration to Python 3.12 microservices.",
      section: "experience",
      supports_requirement: true,
    },
  ],
  contact: null,
  filename: null,
};

const ROW_12 = {
  rank: 2,
  candidate_id: 12,
  label: "Candidate #B12",
  total_score: 72.0,
  fit_tier: "Potential Match",
  breakdown: {
    s_skills: 65,
    s_semantic: 70,
    s_lexical: 60,
    s_experience: 85,
    s_education: 100,
    semantic_available: true,
    matched_skills: ["python"],
    missing_skills: ["docker"],
    knockout_flags: [],
  },
  status: "New",
  total_experience_years: 6.0,
  summary: "Solid API engineer.",
  gaps: ["Missing Docker"],
  interview_questions: ["Walk through your deployment pipeline."],
  evidence: [],
  contact: null,
  filename: null,
};

let notesStore: {
  id: number;
  candidate_id: number;
  created_at: string;
  author: string | null;
  note: string;
}[] = [
  {
    id: 1,
    candidate_id: 11,
    created_at: "2026-12-24T01:00:00Z",
    author: "Jordan",
    note: "Great distributed systems fundamentals.",
  },
];

const server = setupServer(
  http.get(`${BASE}/health`, () => HttpResponse.json({ status: "ok" })),
  http.get(`${BASE}/limits`, () =>
    HttpResponse.json({ max_file_size_mb: 10, max_batch_files: 50 }),
  ),
  http.get(`${BASE}/jobs/1`, () => HttpResponse.json(JOB_DETAIL)),
  http.get(`${BASE}/jobs/1/runs`, () => HttpResponse.json([])),
  http.get(`${BASE}/jobs/1/rankings`, () =>
    HttpResponse.json({
      run_id: 1,
      job_id: 1,
      created_at: "2026-12-24T00:00:00Z",
      blind: true,
      weights: { w1: 0.35, w2: 0.25, w3: 0.1, w4: 0.2, w5: 0.1 },
      knockout_rules: JOB_DETAIL.requirements.knockout_rules,
      rankings: [ROW_11, ROW_12],
    }),
  ),
  http.get(`${BASE}/candidates/11/notes`, () => HttpResponse.json(notesStore)),
  http.post(`${BASE}/candidates/11/notes`, async ({ request }) => {
    const body = (await request.json()) as { note: string; author?: string | null };
    const created = {
      id: notesStore.length + 1,
      candidate_id: 11,
      created_at: "2026-12-24T02:00:00Z",
      author: body.author ?? null,
      note: body.note,
    };
    notesStore = [created, ...notesStore];
    return HttpResponse.json(created, { status: 201 });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

beforeEach(() => {
  appActions.clearAllLocalData();
  appActions.updatePrefs({ apiBaseUrl: BASE });
  notesStore = [
    {
      id: 1,
      candidate_id: 11,
      created_at: "2026-12-24T01:00:00Z",
      author: "Jordan",
      note: "Great distributed systems fundamentals.",
    },
  ];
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

describe("Step 6 Workspace features", () => {
  it("re-ranks candidates with adjusted weights and displays RankDeltaChip", async () => {
    const user = userEvent.setup();
    server.use(
      http.post(`${BASE}/jobs/1/screen`, () =>
        HttpResponse.json({
          run_id: 2,
          job_id: 1,
          created_at: "2026-12-24T03:00:00Z",
          blind: true,
          weights: { w1: 0.35, w2: 0.25, w3: 0.1, w4: 0.2, w5: 0.1 },
          knockout_rules: [],
          rankings: [
            { ...ROW_12, rank: 1, total_score: 88.0 },
            { ...ROW_11, rank: 2, total_score: 80.0 },
          ],
        }),
      ),
    );

    renderAt("/app/jobs/1/shortlist");
    expect((await screen.findAllByText("Candidate #A11")).length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole("button", { name: /^Re-rank$/i }));
    expect((await screen.findAllByLabelText(/Moved up 1 rank/i)).length).toBeGreaterThanOrEqual(1);
  });

  it("opens CandidateDrawer with quotes, template questions, and adds recruiter note", async () => {
    const user = userEvent.setup();
    renderAt("/app/jobs/1/shortlist/11");

    expect(await screen.findByText(/Template-based from gaps/i)).toBeInTheDocument();
    expect(
      await screen.findByText(/Great distributed systems fundamentals\./i),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Add note/i), "Verify Kafka readiness in tech screen.");
    await user.click(screen.getByRole("button", { name: /Save note/i }));

    expect(await screen.findByText(/Verify Kafka readiness in tech screen\./i)).toBeInTheDocument();
  });

  it("renders CompareView side-by-side and supports Decide & CSV Export", async () => {
    const user = userEvent.setup();
    let csvRequested = false;
    server.use(
      http.get(`${BASE}/jobs/1/rankings.csv`, () => {
        csvRequested = true;
        return new HttpResponse("rank,label\n1,Candidate #A11\n", {
          status: 200,
          headers: {
            "Content-Type": "text/csv",
            "Content-Disposition": 'attachment; filename="job_1_rankings.csv"',
          },
        });
      }),
    );

    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => "blob:mock");
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    }

    const { unmount } = renderAt("/app/jobs/1/compare?ids=11,12");
    expect(await screen.findByText("Compare candidates")).toBeInTheDocument();
    expect(screen.getByText(/#1 Candidate #A11/i)).toBeInTheDocument();
    unmount();

    renderAt("/app/jobs/1/decide");
    expect(
      await screen.findByRole("heading", { name: "5. Decide and export" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Export CSV/i }));
    await waitFor(() => expect(csvRequested).toBe(true));
  });
});

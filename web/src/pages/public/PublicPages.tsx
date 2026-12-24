import { AlertTriangle, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";

import { FloatingNav, SiteFooter } from "../../components/marketing/MarketingChrome";
import { MotionButton } from "../../components/ui/MotionButton";
import { DISPLAY_API_BASE_URL } from "../../config";

export function ResponsibleAiPage() {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <FloatingNav />
      <main className="mx-auto max-w-3xl px-4 py-14 space-y-8">
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-[0.12em] text-accent">Transparency</p>
          <h1 className="font-display text-3xl font-semibold">Responsible AI & Data Handling</h1>
          <p className="text-sm text-ink-muted">
            How scoring works, what Blind Screening masks, and where human judgment is required.
          </p>
        </div>

        <section className="glass-card rounded-panel p-6 space-y-3">
          <h2 className="font-display text-lg font-semibold">How hybrid scoring works</h2>
          <p className="text-sm leading-relaxed text-ink-muted">
            Candidates are scored using five transparent signals: Skills (alias normalization plus
            experience corroboration), Semantic similarity (<code>gemini-embedding-001</code>),
            Keyword overlap (BM25/TF-IDF lexical channel), Experience (merged date intervals to
            prevent overlap double-counting), and Education alignment. If semantic embeddings are
            unavailable during a run, the UI displays a visible notice and remaining weights
            normalize cleanly to 100%.
          </p>
        </section>

        <section className="glass-card rounded-panel p-6 space-y-3">
          <h2 className="font-display text-lg font-semibold">
            What Blind Screening does—and does not—guarantee
          </h2>
          <p className="text-sm leading-relaxed text-ink-muted">
            By default, API rankings and CSV exports use <code>blind=true</code>, hiding{" "}
            <code>full_name</code>, <code>email</code>, <code>phone</code>, <code>location</code>,
            social links, and original filenames, and replacing labels with sequential{" "}
            <code>Candidate #...</code> identifiers. Before LLM extraction, contact PII is also
            scrubbed from resume text.
          </p>
          <p className="text-sm leading-relaxed text-ink-muted">
            <strong>Honest limitation:</strong> Blind Screening is a bias-reduction aid, not a legal
            compliance certification. Name detection in free-form resume prose uses heuristics and
            can miss unusual names or indirect identity signals such as university or employer
            names.
          </p>
        </section>

        <section className="glass-card rounded-panel p-6 space-y-3">
          <h2 className="font-display text-lg font-semibold">What is stored & deleted</h2>
          <p className="text-sm leading-relaxed text-ink-muted">
            The backend stores job descriptions, redacted resume text, parsed structured profiles
            (including contact details for post-blind review), screening run weights, scores, and
            recruiter notes. Deleting a job (<code>DELETE /jobs/{"{id}"}</code>) or candidate (
            <code>DELETE /candidates/{"{id}"}</code>) cascades and deletes all associated rows.
          </p>
        </section>

        <div>
          <Link to="/app">
            <MotionButton variant="solid-accent" icon="arrow">
              Open workspace
            </MotionButton>
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

export function DocsPage() {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <FloatingNav />
      <main className="mx-auto max-w-3xl px-4 py-14 space-y-8">
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-[0.12em] text-accent">REST API</p>
          <h1 className="font-display text-3xl font-semibold">API Documentation</h1>
          <p className="text-sm text-ink-muted">
            The FastAPI backend exposes interactive OpenAPI docs and optional <code>X-API-Key</code>{" "}
            authentication.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <a
            href={`${DISPLAY_API_BASE_URL}/docs`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-11 items-center gap-2 rounded-pill bg-accent px-5 text-xs font-semibold text-accent-ink hover:brightness-105"
          >
            Open Swagger UI ({DISPLAY_API_BASE_URL}/docs)
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>

        <section className="glass-card rounded-panel p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">Quick curl examples</h2>
          <pre className="overflow-x-auto rounded-control border border-line bg-canvas p-4 font-mono text-xs leading-relaxed text-ink">
            {`# 1. Check API health
curl -s ${DISPLAY_API_BASE_URL}/health

# 2. Create a job from a description
curl -s -X POST ${DISPLAY_API_BASE_URL}/jobs \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: $API_KEY" \\
  -d '{"jd_text": "Senior Backend Engineer requiring Python, FastAPI, and PostgreSQL (5+ years)."}'

# 3. Fetch blind rankings (default) or include identities (blind=false)
curl -s "${DISPLAY_API_BASE_URL}/jobs/1/rankings?blind=true" -H "X-API-Key: $API_KEY"
curl -s "${DISPLAY_API_BASE_URL}/jobs/1/rankings.csv?blind=true" -H "X-API-Key: $API_KEY"`}
          </pre>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

export function LegalPlaceholderPage({ title }: { title: string }) {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <FloatingNav />
      <main className="mx-auto max-w-3xl px-4 py-14 space-y-6">
        <div
          role="note"
          className="flex items-start gap-3 rounded-panel border border-tier-potential/45 bg-tier-potential/10 p-4 text-sm text-ink"
        >
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-tier-potential"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">Draft: not legal advice, replace before launch</p>
            <p className="mt-1 text-xs text-ink-muted">
              This is a placeholder page for the project prototype. Replace with
              organization-reviewed legal copy before deploying to external users.
            </p>
          </div>
        </div>

        <h1 className="font-display text-3xl font-semibold">{title}</h1>
        <p className="text-sm leading-relaxed text-ink-muted">
          No binding terms or privacy disclosures are published at this placeholder route. Refer to{" "}
          <Link to="/responsible-ai" className="text-accent hover:underline">
            Responsible AI
          </Link>{" "}
          for technical details on what the prototype stores and processes.
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}

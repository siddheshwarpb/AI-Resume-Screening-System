import { useState } from "react";
import { m } from "motion/react";
import {
  CheckCircle2,
  ChevronDown,
  Code2,
  FileSearch,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { Link } from "react-router-dom";

import type { MatchBreakdown } from "../../api/client";
import {
  BentoCard,
  CapMarquee,
  EyebrowPill,
  FloatingNav,
  GlassStatTile,
  ProductWindow,
  SiteFooter,
} from "../../components/marketing/MarketingChrome";
import {
  BlurScrollTitle,
  ComponentStage,
  RhythmicRepeater,
  SpatialTextReveal,
} from "../../components/marketing/MotionTemplates";
import { TierBadge } from "../../components/ui/Badge";
import { EvidenceStrip } from "../../components/ui/EvidenceStrip";
import { MotionButton } from "../../components/ui/MotionButton";
import { DEFAULT_WEIGHTS, DISPLAY_API_BASE_URL, FIT_TIERS } from "../../config";
import { DURATIONS, EASINGS } from "../../motion/motion";
import { useMotionSettings } from "../../motion/MotionProvider";

const SAMPLE_ROWS: {
  rank: number;
  label: string;
  score: number;
  tier: string;
  years: number;
  breakdown: MatchBreakdown;
  quote: { requirement: string; quote: string; section: string; supports_requirement: boolean };
}[] = [
  {
    rank: 1,
    label: "Candidate #A101",
    score: 88.4,
    tier: FIT_TIERS.STRONG,
    years: 6.5,
    breakdown: {
      s_skills: 92,
      s_semantic: 84,
      s_lexical: 78,
      s_experience: 94,
      s_education: 100,
      semantic_available: true,
      matched_skills: ["Python", "FastAPI", "PostgreSQL", "Docker"],
      missing_skills: ["Kafka"],
      knockout_flags: [],
    },
    quote: {
      requirement: "FastAPI",
      quote:
        "Built high-throughput payment webhooks in Python using FastAPI and PostgreSQL with zero-downtime migrations.",
      section: "experience",
      supports_requirement: true,
    },
  },
  {
    rank: 2,
    label: "Candidate #B204",
    score: 74.1,
    tier: FIT_TIERS.POTENTIAL,
    years: 4.5,
    breakdown: {
      s_skills: 75,
      s_semantic: 72,
      s_lexical: 64,
      s_experience: 76,
      s_education: 100,
      semantic_available: true,
      matched_skills: ["Python", "PostgreSQL"],
      missing_skills: ["FastAPI", "AWS"],
      knockout_flags: [],
    },
    quote: {
      requirement: "PostgreSQL",
      quote:
        "Optimized PostgreSQL reporting queries and ledger indexing across regional financial services.",
      section: "experience",
      supports_requirement: true,
    },
  },
  {
    rank: 3,
    label: "Candidate #C309",
    score: 48.2,
    tier: FIT_TIERS.LOW,
    years: 1.5,
    breakdown: {
      s_skills: 35,
      s_semantic: 52,
      s_lexical: 40,
      s_experience: 45,
      s_education: 100,
      semantic_available: true,
      matched_skills: ["Docker"],
      missing_skills: ["Python", "FastAPI", "PostgreSQL"],
      knockout_flags: [],
    },
    quote: {
      requirement: "Docker",
      quote: "Packaged internal analytics notebooks in Docker containers for weekly cron jobs.",
      section: "experience",
      supports_requirement: true,
    },
  },
];

const WORKFLOW_STEPS = [
  {
    code: "01/04",
    title: "Paste the job description",
    summary:
      "Structured criteria (must-have skills, nice-to-have skills, minimum years, education) are extracted for you to inspect before any resume is scored.",
    windowTitle: "Step 1 · Requirements extracted",
  },
  {
    code: "02/04",
    title: "Upload resumes in bulk",
    summary:
      "Drop PDF, DOCX, TXT, or ZIP bundles. Duplicates, corrupt files, zip-bomb archives, and hidden prompt-injection instructions are caught and reported by filename.",
    windowTitle: "Step 2 · Ingestion & sanitization report",
  },
  {
    code: "03/04",
    title: "Review the ranked, explained shortlist",
    summary:
      "Every score breaks down into five visible signals paired with verbatim quotes copied straight from the candidate's experience, plus template interview prompts.",
    windowTitle: "Step 3 · Explained shortlist (Blind ON)",
  },
  {
    code: "04/04",
    title: "Tune weights, compare, decide & export",
    summary:
      "Rebalance the five weights and re-rank cached candidates cleanly. Toggle Blind Mode off only for final review, record notes, and export formula-safe CSV.",
    windowTitle: "Step 4 · Weight calibration & export",
  },
];

const FAQS = [
  {
    q: "Who decides who gets interviewed or hired?",
    a: "A person always makes the call. Candidates are ranked with transparent signals, and setting a status (Shortlisted, Hold, or Rejected) is strictly a human action—nothing is rejected automatically.",
  },
  {
    q: "What file types are supported?",
    a: "PDF, DOCX (paragraphs and tables), plain TXT, and ZIP archives containing resumes. ZIP uploads check compression ratios, block nested archives, and reject path-traversal entries.",
  },
  {
    q: "Does it read scanned PDFs?",
    a: "Yes. When a PDF page contains little or no selectable text, ingestion falls back cleanly to OCR via Gemini Vision (requires valid API quota).",
  },
  {
    q: "Does the system ever reject candidates automatically?",
    a: "No. Even when an optional knockout rule triggers (for example below minimum years), the candidate stays visible in the shortlist with the “Disqualified / Review” badge so a recruiter verifies it.",
  },
  {
    q: "What data is stored and how can it be deleted?",
    a: "The database stores your job descriptions, redacted resume text, extracted candidate profiles (including contact details shown only when Blind Mode is turned off), scores, and recruiter notes. You can delete individual candidates or entire jobs via the workspace or DELETE endpoints.",
  },
  {
    q: "Can I adjust what matters most in the scoring?",
    a: "Yes. Five sliders control the weight of Skills, Semantic similarity, Keyword overlap, Experience, and Education, auto-normalized to 100%. Re-ranking reuses cached candidate extractions and embeddings without making new model calls.",
  },
  {
    q: "How is keyword stuffing handled?",
    a: "Skills listed in a resume header without corroborating evidence inside work experience or projects are down-weighted by the skill matcher, rather than receiving full credit from raw keyword matching.",
  },
  {
    q: "What are the system's known limits?",
    a: "Scores are decision support, not objective truth. Benchmark metrics come from a small 30-resume synthetic evaluation set, LLM extraction can occasionally misread unusual layouts, and heuristic name redaction in raw text is not a legal compliance guarantee.",
  },
];

export default function LandingPage() {
  const { animationsPaused } = useMotionSettings();
  const [activeScene, setActiveScene] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [expandedHeroRow, setExpandedHeroRow] = useState(0);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-canvas text-ink">
      <FloatingNav />

      {/* B6.1 Hero Section */}
      <section className="relative overflow-hidden pb-20 pt-14 sm:pt-20">
        {/* Ambient halftone backdrop (decorative only) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 -z-0 flex justify-center opacity-50"
        >
          <img
            src="/textures/halftone-plume.webp"
            alt=""
            className="h-[540px] w-[1400px] max-w-none object-cover object-top select-none"
          />
        </div>

        <div className="relative z-10 mx-auto max-w-[1200px] px-4">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="min-w-0 space-y-6 lg:col-span-6">
              <EyebrowPill>Explainable first-pass screening</EyebrowPill>

              <h1 className="gradient-headline font-display text-3xl font-semibold leading-[1.12] tracking-tight sm:text-5xl">
                Paste the job. Upload the resumes. Get a ranked shortlist you can explain.
              </h1>

              <p className="max-w-xl text-sm leading-relaxed text-ink-muted sm:text-base">
                Upload PDF, DOCX, TXT, or ZIP bundles against any job description and inspect a
                five-signal ranking backed by verbatim quotes from each resume. Recruiter judgment
                stays in charge.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link to="/app">
                  <MotionButton
                    variant="solid-accent"
                    size="lg"
                    hover="magnetic"
                    ripple
                    icon="arrow"
                  >
                    Open workspace
                  </MotionButton>
                </Link>
                <a
                  href="#how-it-works"
                  className="inline-flex h-12 items-center rounded-pill border border-line bg-surface-1/80 px-4 text-xs font-medium uppercase tracking-[0.08em] text-ink hover:border-line-strong sm:px-5"
                >
                  See how scoring works
                </a>
              </div>

              <ul className="space-y-1.5 pt-2 text-xs text-ink-muted">
                <li className="flex items-center gap-2">
                  <CheckCircle2
                    className="h-3.5 w-3.5 shrink-0 text-tier-strong"
                    aria-hidden="true"
                  />
                  <span>Reads PDF (with OCR fallback), DOCX tables, TXT, and ZIP archives</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2
                    className="h-3.5 w-3.5 shrink-0 text-tier-strong"
                    aria-hidden="true"
                  />
                  <span>Blind Mode masks names, emails, phones, and links by default</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2
                    className="h-3.5 w-3.5 shrink-0 text-tier-strong"
                    aria-hidden="true"
                  />
                  <span>No candidate is ever rejected automatically</span>
                </li>
              </ul>
            </div>

            {/* Right: Hero single orchestrated product showcase labeled Sample data */}
            <div className="min-w-0 lg:col-span-6">
              <m.div
                initial={animationsPaused ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: DURATIONS.medium, ease: EASINGS.standard }}
              >
                <ProductWindow
                  title="Senior Backend Engineer · Shortlist (Blind ON)"
                  badge="Sample data"
                >
                  <div className="space-y-3">
                    {SAMPLE_ROWS.map((row, idx) => {
                      const expanded = expandedHeroRow === idx;
                      return (
                        <div
                          key={row.label}
                          className={`rounded-panel border p-3.5 transition-colors ${
                            expanded
                              ? "border-line-strong bg-surface-2/80"
                              : "border-line bg-surface-1/80 hover:border-line-strong"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setExpandedHeroRow(idx)}
                            className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
                            aria-expanded={expanded}
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="font-display text-sm font-semibold tabular-nums text-ink-muted">
                                #{row.rank}
                              </span>
                              <span className="truncate font-medium text-sm text-ink">
                                {row.label}
                              </span>
                              <span className="text-xs tabular-nums text-ink-muted">
                                {row.years.toFixed(1)}y
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <TierBadge tier={row.tier} />
                              <span className="font-display text-base font-semibold tabular-nums text-ink">
                                {row.score.toFixed(1)}
                              </span>
                            </div>
                          </button>

                          <div className="mt-2.5">
                            <EvidenceStrip
                              breakdown={row.breakdown}
                              weights={DEFAULT_WEIGHTS}
                              evidence={[row.quote]}
                              compact={!expanded}
                              showQuote={expanded}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </ProductWindow>
              </m.div>
            </div>
          </div>
        </div>
      </section>

      {/* B6.2 Capabilities Marquee (verified technical features only, no fake logos) */}
      <CapMarquee />

      {/* The Problem (no numbering on non-sequential statements) */}
      <section className="mx-auto max-w-[1200px] px-4 py-20">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-accent">The problem</p>
          <BlurScrollTitle className="font-display text-2xl font-semibold sm:text-3xl">
            First-pass screening fails when volume meets opaque scoring.
          </BlurScrollTitle>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            {
              title: "Uneven attention under volume",
              body: "Reading two hundred resumes manually means candidates at the bottom of the stack rarely get the same focus as the first ten.",
            },
            {
              title: "Keyword stuffing games simple filters",
              body: "Checklist matchers reward resumes that pack buzzwords into a skills header without using those tools in real projects.",
            },
            {
              title: "Black-box numbers nobody trusts",
              body: "A single match percentage without evidence forces hiring managers to re-read every PDF just to verify why someone ranked #1.",
            },
          ].map((item, idx) => (
            <RhythmicRepeater key={item.title} index={idx}>
              <div className="glass-card h-full rounded-panel p-6 space-y-2">
                <h3 className="font-display text-base font-semibold text-ink">{item.title}</h3>
                <p className="text-sm leading-relaxed text-ink-muted">{item.body}</p>
              </div>
            </RhythmicRepeater>
          ))}
        </div>
      </section>

      {/* B6.3 How it works (01/04..04/04 Pinned Scene Sequence) */}
      <section id="how-it-works" className="relative border-y border-line bg-surface-1/35 py-20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center opacity-35"
        >
          <img
            src="/textures/halftone-arc.webp"
            alt=""
            className="h-[420px] w-[1400px] max-w-none object-cover select-none"
          />
        </div>

        <div className="relative z-10 mx-auto max-w-[1200px] px-4">
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
            <div className="min-w-0 space-y-6 lg:col-span-5">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-accent tabular-nums">
                  <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
                  <span>{WORKFLOW_STEPS[activeScene]!.code}</span>
                </div>
                <SpatialTextReveal>
                  <h2 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
                    How it works, step by step
                  </h2>
                </SpatialTextReveal>
              </div>

              <div className="space-y-2.5" role="tablist" aria-label="Workflow steps">
                {WORKFLOW_STEPS.map((st, idx) => {
                  const active = idx === activeScene;
                  return (
                    <button
                      key={st.code}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveScene(idx)}
                      className={`w-full rounded-panel border p-4 text-left transition-colors ${
                        active
                          ? "border-accent/50 bg-surface-2"
                          : "border-line bg-surface-1/70 hover:border-line-strong"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-semibold text-ink">
                          {st.title}
                        </span>
                        <span className="text-[11px] font-medium tabular-nums text-accent">
                          {st.code}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{st.summary}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="min-w-0 lg:sticky lg:top-24 lg:col-span-7">
              <ComponentStage>
                <ProductWindow title={WORKFLOW_STEPS[activeScene]!.windowTitle} badge="Sample data">
                  {activeScene === 0 && (
                    <div className="space-y-4 text-xs">
                      <div className="grid grid-cols-2 gap-3 rounded-control border border-line bg-surface-2/60 p-3">
                        <div>
                          <span className="text-ink-muted">Role title</span>
                          <p className="mt-0.5 font-medium text-ink">Senior Backend Engineer</p>
                        </div>
                        <div>
                          <span className="text-ink-muted">Minimum experience</span>
                          <p className="mt-0.5 font-medium tabular-nums text-ink">5 years</p>
                        </div>
                      </div>
                      <div>
                        <p className="text-ink-muted">Extracted must-have skills</p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {["Python", "FastAPI", "PostgreSQL", "Docker", "AWS"].map((s) => (
                            <span
                              key={s}
                              className="rounded-control border border-accent/35 bg-accent/10 px-2.5 py-1 text-xs font-medium text-ink"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {activeScene === 1 && (
                    <div className="space-y-3 text-xs">
                      <div className="grid grid-cols-4 gap-2">
                        {[
                          { label: "Found", val: "12" },
                          { label: "Added", val: "10" },
                          { label: "Duplicates", val: "1" },
                          { label: "Failed", val: "1" },
                        ].map((stat) => (
                          <div
                            key={stat.label}
                            className="rounded-control border border-line bg-surface-2/70 p-2.5"
                          >
                            <p className="text-ink-muted">{stat.label}</p>
                            <p className="mt-0.5 font-display text-lg font-semibold tabular-nums text-ink">
                              {stat.val}
                            </p>
                          </div>
                        ))}
                      </div>
                      <p className="rounded-control border border-tier-potential/35 bg-tier-potential/10 px-3 py-2 text-ink">
                        Instructions removed from 1 resume during sanitization.
                      </p>
                      <p className="text-ink-muted">
                        <span className="font-medium text-danger">corrupt_scan.pdf:</span>{" "}
                        Password-protected PDF cannot be decrypted without key.
                      </p>
                    </div>
                  )}

                  {activeScene === 2 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-ink">
                          #1 {SAMPLE_ROWS[0]!.label} · {SAMPLE_ROWS[0]!.years}y exp
                        </span>
                        <TierBadge tier={SAMPLE_ROWS[0]!.tier} />
                      </div>
                      <EvidenceStrip
                        compact={false}
                        breakdown={SAMPLE_ROWS[0]!.breakdown}
                        weights={DEFAULT_WEIGHTS}
                        evidence={[SAMPLE_ROWS[0]!.quote]}
                      />
                    </div>
                  )}

                  {activeScene === 3 && (
                    <div className="space-y-3 text-xs">
                      <div className="flex items-center justify-between rounded-control border border-line bg-surface-2/70 px-3 py-2">
                        <span className="font-medium text-ink">
                          Skills 35% · Semantic 25% · Keyword 10% · Exp 20% · Edu 10%
                        </span>
                        <span className="text-tier-strong">0 new model calls</span>
                      </div>
                      <p className="text-ink-muted">
                        Export downloads a formula-injection-safe CSV respecting your active Blind
                        Mode state.
                      </p>
                    </div>
                  )}
                </ProductWindow>
              </ComponentStage>
            </div>
          </div>
        </div>
      </section>

      {/* B6.4 Explainability & Safety Bento */}
      <section id="explainability" className="mx-auto max-w-[1200px] px-4 py-20">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <BentoCard
            icon={<FileSearch className="h-4 w-4" aria-hidden="true" />}
            title="Five visible signals & verbatim evidence"
            description="Every total score decomposes into Skills, Semantic similarity, Keyword overlap, Experience, and Education. Supporting quotes are copied verbatim from the resume, and interview prompts are generated deterministically from missing skills—not free-form LLM text."
            visual={
              <EvidenceStrip
                compact={false}
                breakdown={SAMPLE_ROWS[0]!.breakdown}
                weights={DEFAULT_WEIGHTS}
                evidence={[SAMPLE_ROWS[0]!.quote]}
              />
            }
          />

          <BentoCard
            icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
            title="Blind Screening, sanitization & anti-stuffing"
            description="Blind Mode masks candidate names, emails, phones, and links by default. Hidden prompt-injection phrases are stripped before LLM parsing, and skill coverage requires experience corroboration so stuffed headers cannot game the rank."
            visual={
              <div
                className={`relative flex h-40 items-center justify-center overflow-hidden ${
                  animationsPaused ? "rs-paused" : ""
                }`}
              >
                <div className="rs-orbit-ring relative flex h-32 w-32 items-center justify-center rounded-full border border-dashed border-line-strong">
                  <span className="rs-orbit-badge absolute -top-2.5 rounded-pill border border-line-strong bg-surface-2 px-2 py-0.5 text-[10px] text-ink">
                    Blind ON
                  </span>
                  <span className="rs-orbit-badge absolute -bottom-2.5 rounded-pill border border-line-strong bg-surface-2 px-2 py-0.5 text-[10px] text-ink">
                    PII scrub
                  </span>
                </div>
                <div className="absolute flex h-12 w-12 items-center justify-center rounded-panel border border-accent/40 bg-surface-2 text-accent">
                  <Lock className="h-5 w-5" aria-hidden="true" />
                </div>
              </div>
            }
          />
        </div>
      </section>

      {/* B6.5 Numbers you can check */}
      <section className="mx-auto max-w-[1200px] px-4 pb-20">
        <div className="space-y-2">
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-accent">
            Benchmark telemetry
          </p>
          <h2 className="font-display text-2xl font-semibold sm:text-3xl">Numbers you can check</h2>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <GlassStatTile
            value="0.979"
            label="Macro NDCG@10"
            detail="Across 3 synthetic benchmark jobs (10 resumes each)"
          />
          <GlassStatTile
            value="0.929"
            label="Macro Spearman ρ"
            detail="Rank correlation against owner-assigned ground truth"
          />
          <GlassStatTile
            value="0.017 yr"
            label="Experience MAE"
            detail="Merged overlapping date intervals against fixed eval date"
          />
          <GlassStatTile
            value="0"
            label="Calls on weight re-rank"
            detail="Re-ranking reuses SHA-256 cached extraction & embeddings"
          />
        </div>

        <p className="mt-4 text-xs text-ink-muted">
          Measured on the repository’s small 30-resume synthetic benchmark (
          <code>eval/baseline_report.json</code>, documented in <code>docs/TUNING.md</code>). Real
          recruiting pipelines vary, LLM parsing can make errors, and human reviewers own every
          call.
        </p>
      </section>

      {/* B6.6 Where your data goes & For developers */}
      <section className="mx-auto max-w-[1200px] px-4 pb-20">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="glass-card min-w-0 rounded-panel p-6 space-y-3">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-accent" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-ink">Where your data goes</h2>
            </div>
            <p className="text-xs leading-relaxed text-ink-muted">
              Job descriptions (capped at 20,000 chars) and redacted resume text (capped at 40,000
              chars) are sent to Google’s Gemini API for structured extraction and embeddings (
              <code>gemini-embedding-001</code>). The database stores redacted text, parsed
              candidate profiles (including contact fields), scores, and recruiter notes. Delete any
              job or candidate permanently via the workspace or <code>DELETE</code> endpoints.
            </p>
            <Link
              to="/responsible-ai"
              className="inline-block text-xs font-medium text-accent hover:underline"
            >
              Read full Responsible AI & data notes
            </Link>
          </div>

          <div className="glass-card min-w-0 rounded-panel p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Code2 className="h-4 w-4 text-accent" aria-hidden="true" />
              <h2 className="font-display text-lg font-semibold text-ink">For developers</h2>
            </div>
            <p className="text-xs text-ink-muted">
              Open REST API with Swagger docs, optional <code>X-API-Key</code> auth, and cached
              re-ranking.
            </p>
            <pre className="overflow-x-auto rounded-control border border-line bg-canvas p-3 font-mono text-[11px] text-ink">
              {`curl -s ${DISPLAY_API_BASE_URL}/jobs/1/rankings \\
  -H "X-API-Key: $API_KEY"`}
            </pre>
            <Link
              to="/docs"
              className="inline-block text-xs font-medium text-accent hover:underline"
            >
              Explore API endpoints
            </Link>
          </div>
        </div>
      </section>

      {/* B6.7 FAQ (Obsidian Glass Accordion matching screenshot #1 & #6) */}
      <section className="mx-auto max-w-[1200px] px-4 pb-20">
        <div className="glass-card rounded-bento p-6 sm:p-10 space-y-6">
          <div className="space-y-2">
            <EyebrowPill>FAQ</EyebrowPill>
            <h2 className="font-display text-2xl font-semibold sm:text-3xl">Common questions</h2>
            <p className="text-sm text-ink-muted">
              Plain answers about human decision-making, data storage, and scoring limits.
            </p>
          </div>

          <div className="space-y-2.5">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={item.q}
                  data-open={isOpen ? "true" : "false"}
                  className="faq-item rounded-panel border border-line bg-surface-2/50 transition-colors"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                  >
                    <span className="text-sm font-medium text-ink">{item.q}</span>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-line bg-surface-1 text-ink-muted">
                      <ChevronDown
                        className={`h-4 w-4 transition-transform duration-200 ${
                          isOpen ? "rotate-180 text-accent" : ""
                        }`}
                        aria-hidden="true"
                      />
                    </span>
                  </button>
                  <div className="faq-content-grid">
                    <div className="faq-content-inner">
                      <p className="px-5 pb-4 text-xs leading-relaxed text-ink-muted">{item.a}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* B6.8 Closing CTA */}
      <section className="mx-auto max-w-[1200px] px-4 pb-20 text-center space-y-5">
        <h2 className="font-display text-2xl font-semibold sm:text-3xl">
          Ready to run your next shortlist?
        </h2>
        <p className="mx-auto max-w-md text-sm text-ink-muted">
          Create a job, upload a batch of resumes, and verify every ranking against verbatim quotes.
        </p>
        <div>
          <Link to="/app">
            <MotionButton variant="solid-accent" size="lg" icon="arrow">
              Open workspace
            </MotionButton>
          </Link>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}

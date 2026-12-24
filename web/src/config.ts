export const PRODUCT_NAME = "Resume Screener";

export const DEFAULT_API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim() ||
  (import.meta.env.DEV ? "/api" : "http://127.0.0.1:8000");

export const DISPLAY_API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim() || "http://127.0.0.1:8000";

export const CANDIDATE_STATUSES = ["New", "Shortlisted", "Hold", "Rejected"] as const;
export type CandidateStatus = (typeof CANDIDATE_STATUSES)[number];

export const FIT_TIERS = {
  STRONG: "Strong Match",
  POTENTIAL: "Potential Match",
  LOW: "Low Match",
  REVIEW: "Disqualified / Review",
} as const;

export const DEFAULT_WEIGHTS = {
  w1: 0.35,
  w2: 0.25,
  w3: 0.1,
  w4: 0.2,
  w5: 0.1,
} as const;

export const SIGNAL_META = [
  { key: "s_skills", weightKey: "w1", label: "Skills", colorVar: "var(--sig-skills)" },
  {
    key: "s_semantic",
    weightKey: "w2",
    label: "Semantic similarity",
    colorVar: "var(--sig-semantic)",
  },
  { key: "s_lexical", weightKey: "w3", label: "Keyword overlap", colorVar: "var(--sig-lexical)" },
  { key: "s_experience", weightKey: "w4", label: "Experience", colorVar: "var(--sig-experience)" },
  { key: "s_education", weightKey: "w5", label: "Education", colorVar: "var(--sig-education)" },
] as const;

export const SAMPLE_JD = `Senior Backend Engineer - Payments Platform

We are hiring a Senior Backend Engineer to build and operate our payment-processing services.

Must have: 5+ years of professional backend experience; strong Python; experience building REST APIs with FastAPI or a similar framework; PostgreSQL; Docker; deployment on AWS or a comparable cloud.
Nice to have: Kubernetes, Redis, Kafka, PCI-DSS exposure, CI/CD pipelines.
Education: Bachelor's degree in Computer Science or a related field.

Responsibilities: design and scale REST APIs, optimize database queries, own services in production, and mentor junior engineers.`;

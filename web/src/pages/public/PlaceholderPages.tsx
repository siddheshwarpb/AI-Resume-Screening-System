import { Link } from "react-router-dom";

import { PRODUCT_NAME } from "../../config";
import { MotionButton } from "../../components/ui/MotionButton";

export function PlaceholderLandingPage() {
  return (
    <div className="min-h-screen bg-canvas px-6 py-16 text-ink">
      <div className="mx-auto max-w-3xl space-y-6">
        <p className="text-xs uppercase tracking-[0.14em] text-accent">{PRODUCT_NAME}</p>
        <h1 className="font-display text-4xl font-semibold tracking-tight">
          Paste the job. Upload the resumes. Get a ranked shortlist you can explain.
        </h1>
        <p className="text-base text-ink-muted">
          Full Obsidian Glass landing showcase is being assembled in Step 7. Open the live recruiter
          workspace below.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link to="/app">
            <MotionButton variant="solid-accent" icon="arrow">
              Open workspace
            </MotionButton>
          </Link>
          <Link to="/app/jobs/new">
            <MotionButton variant="pill-secondary">New job</MotionButton>
          </Link>
        </div>
      </div>
    </div>
  );
}

export function PlaceholderDocPage({ title }: { title: string }) {
  return (
    <div className="min-h-screen bg-canvas px-6 py-16 text-ink">
      <div className="mx-auto max-w-3xl space-y-4">
        <Link to="/" className="text-xs text-ink-muted hover:text-ink">
          ← Home
        </Link>
        <h1 className="font-display text-2xl font-semibold">{title}</h1>
        <p className="text-sm text-ink-muted">Full documentation page added in Step 7.</p>
      </div>
    </div>
  );
}

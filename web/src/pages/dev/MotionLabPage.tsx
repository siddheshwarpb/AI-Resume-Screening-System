import { useEffect, useState } from "react";
import { m } from "motion/react";

import {
  BlurScrollTitle,
  ComponentStage,
  RhythmicRepeater,
  SpatialTextReveal,
} from "../../components/marketing/MotionTemplates";
import { MotionButton } from "../../components/ui/MotionButton";
import { DURATIONS, EASINGS } from "../../motion/motion";
import { useMotionSettings } from "../../motion/MotionProvider";

export default function MotionLabPage() {
  const { animationsPaused, toggleAnimationsPaused } = useMotionSettings();
  const [tick, setTick] = useState(0);

  // 9s ambient preview loop strictly confined to dev /motion-lab.
  useEffect(() => {
    if (animationsPaused) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 9000);
    return () => window.clearInterval(id);
  }, [animationsPaused]);

  return (
    <div className="min-h-screen bg-canvas px-6 py-12 text-ink">
      <div className="mx-auto max-w-4xl space-y-10">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-accent">Dev Motion Lab</p>
            <h1 className="mt-1 font-display text-2xl font-semibold">
              Governed Motion Templates Showcase
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <MotionButton size="sm" variant="app-secondary" onClick={toggleAnimationsPaused}>
              {animationsPaused ? "Resume motion" : "Pause animations"}
            </MotionButton>
            <MotionButton size="sm" variant="app-primary" onClick={() => setTick((t) => t + 1)}>
              Replay
            </MotionButton>
          </div>
        </header>

        <section key={`blur-${tick}`} className="glass-card rounded-panel p-6 space-y-3">
          <p className="text-xs text-ink-muted">Template 1 · BlurScrollTitle (9s dev loop)</p>
          <BlurScrollTitle className="font-display text-3xl font-semibold">
            Every score traces back to verbatim candidate text.
          </BlurScrollTitle>
        </section>

        <section key={`spatial-${tick}`} className="glass-card rounded-panel p-6 space-y-3">
          <p className="text-xs text-ink-muted">Template 4 · SpatialTextReveal (3D perspective)</p>
          <SpatialTextReveal>
            <h2 className="font-display text-3xl font-semibold gradient-headline-accent">
              Unmatched Signal Clarity & Control
            </h2>
          </SpatialTextReveal>
        </section>

        <section key={`stage-${tick}`} className="space-y-4">
          <p className="text-xs text-ink-muted">
            Template 2 & 3 · ComponentStage + RhythmicRepeater
          </p>
          <ComponentStage className="glass-card rounded-panel p-6">
            <div className="grid gap-3 sm:grid-cols-3">
              {["Skills", "Semantic", "Experience"].map((name, i) => (
                <RhythmicRepeater key={name} index={i}>
                  <m.div className="rounded-control border border-line bg-surface-2 p-4 text-sm font-medium">
                    {name}
                  </m.div>
                </RhythmicRepeater>
              ))}
            </div>
          </ComponentStage>
        </section>

        <p className="text-xs text-ink-muted">
          Transitions: {DURATIONS.normal}s / {DURATIONS.medium}s · Curve [
          {EASINGS.standard.join(", ")}]
        </p>
      </div>
    </div>
  );
}

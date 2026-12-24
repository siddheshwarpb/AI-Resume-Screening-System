import { useState } from "react";
import { RotateCcw, SlidersHorizontal } from "lucide-react";

import type { KnockoutRule, ScoringWeights } from "../../api/client";
import { SIGNAL_META } from "../../config";
import {
  defaultPercentWeights,
  fromPercentWeights,
  rebalancePercentWeights,
  toPercentWeights,
  type PercentWeights,
  type WeightKey,
} from "../../utils/scoring";
import { MotionButton } from "../ui/MotionButton";
import { Slider } from "../ui/Primitives";

export function WeightsPanel({
  initialWeights,
  initialKnockouts = [],
  onRerank,
  pending = false,
  hasCachedRun = false,
}: {
  initialWeights?: ScoringWeights;
  initialKnockouts?: KnockoutRule[];
  onRerank: (weights: ScoringWeights, knockouts: KnockoutRule[]) => void;
  pending?: boolean;
  hasCachedRun?: boolean;
}) {
  const [pct, setPct] = useState<PercentWeights>(() =>
    initialWeights ? toPercentWeights(initialWeights) : defaultPercentWeights(),
  );
  const [knockouts, setKnockouts] = useState<KnockoutRule[]>(initialKnockouts);

  const totalPct = pct.w1 + pct.w2 + pct.w3 + pct.w4 + pct.w5;

  const handleSlider = (key: WeightKey, val: number) => {
    setPct((prev) => rebalancePercentWeights(prev, key, val));
  };

  const toggleKnockout = (idx: number) => {
    setKnockouts((prev) =>
      prev.map((rule, i) => (i === idx ? { ...rule, enabled: !rule.enabled } : rule)),
    );
  };

  return (
    <section
      aria-label="Scoring weights and knockout rules"
      className="rounded-panel border border-line bg-surface-1 p-5 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-accent" aria-hidden="true" />
          <h3 className="font-display text-sm font-semibold text-ink">Scoring weights</h3>
          <span className="rounded-pill border border-line bg-surface-2 px-2 py-0.5 text-[11px] tabular-nums text-ink-muted">
            Total {totalPct}%
          </span>
        </div>

        <button
          type="button"
          onClick={() => setPct(defaultPercentWeights())}
          className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset defaults
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {SIGNAL_META.map((sig) => (
          <Slider
            key={sig.weightKey}
            label={sig.label}
            colorVar={sig.colorVar}
            value={pct[sig.weightKey]}
            onChange={(next) => handleSlider(sig.weightKey, next)}
          />
        ))}
      </div>

      {knockouts.length > 0 && (
        <div className="border-t border-line pt-4 space-y-2">
          <p className="text-xs font-medium text-ink">
            Knockout rules (flags candidate for review)
          </p>
          <div className="flex flex-wrap gap-2">
            {knockouts.map((rule, idx) => (
              <label
                key={`${rule.rule_type}-${rule.value}-${idx}`}
                className="inline-flex items-center gap-2 rounded-control border border-line bg-surface-2 px-3 py-1.5 text-xs text-ink cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={rule.enabled}
                  onChange={() => toggleKnockout(idx)}
                  className="h-3.5 w-3.5 rounded border-line accent-accent"
                />
                <span>
                  {rule.description || `${rule.rule_type.replace(/_/g, " ")}: ${rule.value}`}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="text-xs text-ink-muted">
          {hasCachedRun
            ? "Re-ranks from cached candidate analysis without new model calls."
            : "Adjust weights before running or re-running screening."}
        </p>
        <MotionButton
          type="button"
          variant="app-primary"
          size="sm"
          loading={pending}
          onClick={() => onRerank(fromPercentWeights(pct), knockouts)}
        >
          Re-rank
        </MotionButton>
      </div>
    </section>
  );
}

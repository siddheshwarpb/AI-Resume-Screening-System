import { describe, expect, it } from "vitest";

import { DEFAULT_WEIGHTS } from "../config";
import {
  computeContributions,
  computeRankDeltas,
  defaultPercentWeights,
  rebalancePercentWeights,
} from "./scoring";

describe("computeContributions", () => {
  it("computes weighted contributions matching backend total score", () => {
    const breakdown = {
      s_skills: 80,
      s_semantic: 60,
      s_lexical: 50,
      s_experience: 100,
      s_education: 100,
      semantic_available: true,
    };
    const items = computeContributions({ ...DEFAULT_WEIGHTS }, breakdown);
    const total = items.reduce((acc, i) => acc + i.points, 0);
    // 0.35*80 + 0.25*60 + 0.10*50 + 0.20*100 + 0.10*100 = 28 + 15 + 5 + 20 + 10 = 78
    expect(total).toBeCloseTo(78, 2);
  });

  it("drops semantic signal and rescales remaining weights when semantic_available is false", () => {
    const breakdown = {
      s_skills: 80,
      s_semantic: 0,
      s_lexical: 50,
      s_experience: 100,
      s_education: 100,
      semantic_available: false,
    };
    const items = computeContributions({ ...DEFAULT_WEIGHTS }, breakdown);
    const sem = items.find((i) => i.key === "s_semantic")!;
    expect(sem.subScore).toBeNull();
    expect(sem.points).toBe(0);
    const activeWeightSum = items.reduce((acc, i) => acc + i.effectiveWeight, 0);
    expect(activeWeightSum).toBeCloseTo(1.0, 5);
  });
});

describe("rebalancePercentWeights", () => {
  it("keeps integer sliders summing to 100 across repeated edits", () => {
    let weights = defaultPercentWeights();
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBe(100);

    weights = rebalancePercentWeights(weights, "w1", 50);
    expect(weights.w1).toBe(50);
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBe(100);

    weights = rebalancePercentWeights(weights, "w4", 10);
    expect(weights.w4).toBe(10);
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBe(100);

    weights = rebalancePercentWeights(weights, "w2", 100);
    expect(weights).toEqual({ w1: 0, w2: 100, w3: 0, w4: 0, w5: 0 });

    // Recover gracefully when all others are 0.
    weights = rebalancePercentWeights(weights, "w2", 60);
    expect(weights.w2).toBe(60);
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBe(100);
  });
});

describe("computeRankDeltas", () => {
  it("returns positive delta when rank improves and negative when rank drops", () => {
    const prev = [
      { candidate_id: 1, rank: 1 },
      { candidate_id: 2, rank: 2 },
      { candidate_id: 3, rank: 3 },
    ];
    const curr = [
      { candidate_id: 3, rank: 1 },
      { candidate_id: 1, rank: 2 },
      { candidate_id: 2, rank: 3 },
    ];
    expect(computeRankDeltas(prev, curr)).toEqual({
      3: 2,
      1: -1,
      2: -1,
    });
  });
});

import { DEFAULT_WEIGHTS, SIGNAL_META } from "../config";

export interface Weights {
  w1: number;
  w2: number;
  w3: number;
  w4: number;
  w5: number;
}

export type WeightKey = keyof Weights;

export interface BreakdownLike {
  s_skills: number;
  s_semantic: number;
  s_lexical: number;
  s_experience: number;
  s_education: number;
  semantic_available: boolean;
}

export interface SignalContribution {
  key: string;
  weightKey: WeightKey;
  label: string;
  colorVar: string;
  subScore: number | null;
  weight: number;
  effectiveWeight: number;
  points: number;
}

/**
 * Mirrors src/pipeline.py::weighted_contributions exactly:
 * when semantic_available is false, s_semantic is dropped and remaining weights rescale to sum to 1.
 */
export function computeContributions(w: Weights, b: BreakdownLike): SignalContribution[] {
  const active = SIGNAL_META.map((m) => {
    const sub = m.key === "s_semantic" && !b.semantic_available ? null : b[m.key];
    return { meta: m, wt: w[m.weightKey], sub };
  });
  const wsum = active.reduce((acc, item) => (item.sub !== null ? acc + item.wt : acc), 0);

  return active.map(({ meta, wt, sub }) => {
    if (sub === null || wsum <= 0) {
      return {
        key: meta.key,
        weightKey: meta.weightKey,
        label: meta.label,
        colorVar: meta.colorVar,
        subScore: sub,
        weight: wt,
        effectiveWeight: 0,
        points: 0,
      };
    }
    const effective = wt / wsum;
    return {
      key: meta.key,
      weightKey: meta.weightKey,
      label: meta.label,
      colorVar: meta.colorVar,
      subScore: sub,
      weight: wt,
      effectiveWeight: effective,
      points: Math.round(effective * sub * 100) / 100,
    };
  });
}

export type PercentWeights = Record<WeightKey, number>;

export function toPercentWeights(w: Weights): PercentWeights {
  const raw = {
    w1: w.w1 * 100,
    w2: w.w2 * 100,
    w3: w.w3 * 100,
    w4: w.w4 * 100,
    w5: w.w5 * 100,
  };
  return largestRemainder100(raw);
}

export function fromPercentWeights(pct: PercentWeights): Weights {
  return {
    w1: pct.w1 / 100,
    w2: pct.w2 / 100,
    w3: pct.w3 / 100,
    w4: pct.w4 / 100,
    w5: pct.w5 / 100,
  };
}

export function defaultPercentWeights(): PercentWeights {
  return toPercentWeights({ ...DEFAULT_WEIGHTS });
}

function largestRemainder100(exact: Record<WeightKey, number>): PercentWeights {
  const keys: WeightKey[] = ["w1", "w2", "w3", "w4", "w5"];
  const floored = {} as PercentWeights;
  const remainders: { k: WeightKey; rem: number }[] = [];
  let sum = 0;
  for (const k of keys) {
    const val = Math.max(0, Math.min(100, exact[k]));
    const f = Math.floor(val);
    floored[k] = f;
    sum += f;
    remainders.push({ k, rem: val - f });
  }
  remainders.sort((a, b) => b.rem - a.rem);
  let left = 100 - sum;
  for (let i = 0; i < remainders.length && left > 0; i++) {
    floored[remainders[i]!.k] += 1;
    left--;
  }
  return floored;
}

/**
 * Rebalance 5 integer percentages to always sum to 100 when one slider moves.
 * Uses proportional redistribution + largest-remainder rounding.
 */
export function rebalancePercentWeights(
  current: PercentWeights,
  changed: WeightKey,
  nextValRaw: number,
): PercentWeights {
  const nextVal = Math.max(0, Math.min(100, Math.round(nextValRaw)));
  const others: WeightKey[] = (["w1", "w2", "w3", "w4", "w5"] as WeightKey[]).filter(
    (k) => k !== changed,
  );
  const remaining = 100 - nextVal;
  const otherSum = others.reduce((acc, k) => acc + current[k], 0);

  const exact = { ...current, [changed]: nextVal } as Record<WeightKey, number>;
  if (otherSum <= 0) {
    const even = remaining / others.length;
    for (const k of others) exact[k] = even;
  } else {
    for (const k of others) {
      exact[k] = (current[k] / otherSum) * remaining;
    }
  }
  const rounded = largestRemainder100(exact);
  // Guarantee changed slider stays pinned at requested integer value.
  if (rounded[changed] !== nextVal) {
    const diff = nextVal - rounded[changed];
    rounded[changed] = nextVal;
    const adjustKey =
      others.find((k) => rounded[k] + diff >= 0 && rounded[k] + diff <= 100) ?? others[0]!;
    rounded[adjustKey] += diff;
  }
  return rounded;
}

export function computeRankDeltas(
  previous: { candidate_id: number; rank: number }[],
  current: { candidate_id: number; rank: number }[],
): Record<number, number> {
  const prevMap = new Map(previous.map((r) => [r.candidate_id, r.rank]));
  const deltas: Record<number, number> = {};
  for (const row of current) {
    const oldRank = prevMap.get(row.candidate_id);
    if (oldRank !== undefined) {
      // Positive means moved up (e.g. rank 4 -> rank 2 = +2).
      deltas[row.candidate_id] = oldRank - row.rank;
    }
  }
  return deltas;
}

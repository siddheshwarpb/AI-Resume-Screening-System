/** Central motion tokens (B8 & Master 6.6). No magic numbers in components. */

export const DURATIONS = {
  fast: 0.12,
  normal: 0.2,
  medium: 0.32,
  slow: 0.6,
} as const;

export const EASINGS = {
  standard: [0.22, 1, 0.36, 1] as const,
  snappy: [0.2, 0.8, 0.2, 1] as const,
  linear: "linear" as const,
};

export const SPRINGS = {
  press: { type: "spring" as const, stiffness: 520, damping: 32, mass: 0.7 },
  reorder: { type: "spring" as const, stiffness: 420, damping: 34, mass: 0.8 },
  tab: { type: "spring" as const, stiffness: 460, damping: 36 },
  drawer: { type: "spring" as const, stiffness: 360, damping: 34 },
};

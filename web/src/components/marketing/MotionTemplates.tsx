import React from "react";
import { m } from "motion/react";

import { DURATIONS, EASINGS } from "../../motion/motion";
import { useMotionSettings } from "../../motion/MotionProvider";

/** Template 1: Scroll-triggered blur-to-sharp headline reveal (static under reduced motion). */
export function BlurScrollTitle({
  as: Tag = "h2",
  children,
  className = "",
}: {
  as?: "h1" | "h2" | "h3";
  children: React.ReactNode;
  className?: string;
}) {
  const { animationsPaused } = useMotionSettings();
  if (animationsPaused) {
    return <Tag className={className}>{children}</Tag>;
  }
  const MotionTag = m[Tag];
  return (
    <MotionTag
      initial={{ opacity: 0.25, filter: "blur(6px)", y: 8 }}
      whileInView={{ opacity: 1, filter: "blur(0px)", y: 0 }}
      viewport={{ once: true, amount: 0.35 }}
      transition={{ duration: DURATIONS.medium, ease: EASINGS.standard }}
      className={className}
    >
      {children}
    </MotionTag>
  );
}

/** Template 2: Measured stage container reveal for product showcases. */
export function ComponentStage({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { animationsPaused } = useMotionSettings();
  if (animationsPaused) {
    return <div className={className}>{children}</div>;
  }
  return (
    <m.div
      initial={{ opacity: 0, y: 14, scale: 0.99 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: DURATIONS.medium, ease: EASINGS.standard }}
      className={className}
    >
      {children}
    </m.div>
  );
}

/** Template 3: Staggered item entrance for repeated grid items. */
export function RhythmicRepeater({
  index,
  children,
  className = "",
}: {
  index: number;
  children: React.ReactNode;
  className?: string;
}) {
  const { animationsPaused } = useMotionSettings();
  if (animationsPaused) {
    return <div className={className}>{children}</div>;
  }
  return (
    <m.div
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{
        duration: DURATIONS.normal,
        delay: Math.min(index * 0.06, 0.24),
        ease: EASINGS.standard,
      }}
      className={className}
    >
      {children}
    </m.div>
  );
}

/** Template 4: Measured 3D perspective text reveal (strictly suppressed when reduced motion / paused). */
export function SpatialTextReveal({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { animationsPaused } = useMotionSettings();
  if (animationsPaused) {
    return <div className={className}>{children}</div>;
  }
  return (
    <div style={{ perspective: "900px" }}>
      <m.div
        initial={{ opacity: 0.2, rotateX: 16, y: 10 }}
        whileInView={{ opacity: 1, rotateX: 0, y: 0 }}
        viewport={{ once: true, amount: 0.4 }}
        transition={{ duration: DURATIONS.medium, ease: EASINGS.standard }}
        className={className}
      >
        {children}
      </m.div>
    </div>
  );
}

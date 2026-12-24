import React, { createContext, useContext, useEffect, useState } from "react";
import { LazyMotion, MotionConfig, domAnimation } from "motion/react";

import { useAppStore } from "../store/appStore";

interface MotionContextValue {
  reducedMotion: boolean;
  animationsPaused: boolean;
  setAnimationsPaused: (paused: boolean) => void;
  toggleAnimationsPaused: () => void;
}

const MotionCtx = createContext<MotionContextValue>({
  reducedMotion: false,
  animationsPaused: false,
  setAnimationsPaused: () => {},
  toggleAnimationsPaused: () => {},
});

export function MotionProvider({ children }: { children: React.ReactNode }) {
  const userReduceMotion = useAppStore((s) => s.prefs.reduceMotion);
  const animationsPaused = useAppStore((s) => s.prefs.pauseAnimations);
  const setAnimationsPaused = useAppStore((s) => s.setPauseAnimations);

  const [osReduce, setOsReduce] = useState<boolean>(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setOsReduce(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const reducedMotion = Boolean(userReduceMotion || osReduce);

  return (
    <MotionCtx.Provider
      value={{
        reducedMotion,
        animationsPaused: animationsPaused || reducedMotion,
        setAnimationsPaused,
        toggleAnimationsPaused: () => setAnimationsPaused(!animationsPaused),
      }}
    >
      <LazyMotion features={domAnimation} strict>
        <MotionConfig reducedMotion={reducedMotion ? "always" : "never"}>{children}</MotionConfig>
      </LazyMotion>
    </MotionCtx.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useMotionSettings() {
  return useContext(MotionCtx);
}

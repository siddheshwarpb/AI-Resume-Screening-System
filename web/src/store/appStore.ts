import { useSyncExternalStore } from "react";

import { DEFAULT_API_BASE_URL } from "../config";

export type ThemeChoice = "dark" | "light" | "system";

export interface Prefs {
  theme: ThemeChoice;
  reduceMotion: boolean;
  pauseAnimations: boolean;
  defaultBlind: boolean;
  apiBaseUrl: string;
  rememberApiKey: boolean;
}

export type UploadFileStage =
  | "queued"
  | "uploading"
  | "reading"
  | "extracting"
  | "done"
  | "duplicate"
  | "failed";

export interface UploadJobProgress {
  jobId: number;
  active: boolean;
  files: { name: string; stage: UploadFileStage; detail?: string }[];
  report?: {
    files_found: number;
    added: number;
    duplicates: number;
    injections_stripped: number;
    failed: { filename: string; reason: string }[];
  };
  error?: string;
}

export interface AppState {
  prefs: Prefs;
  apiKey: string;
  jdDraft: string;
  uploadsByJob: Record<number, UploadJobProgress>;
  sessionBlindByJob: Record<number, boolean | undefined>;
}

const PREFS_KEY = "rs_prefs";
const SESSION_API_KEY = "rs_api_key";
const LOCAL_API_KEY = "rs_api_key_remembered";
const JD_DRAFT_KEY = "rs_jd_draft";

const DEFAULT_PREFS: Prefs = {
  theme: "dark",
  reduceMotion: false,
  pauseAnimations: false,
  defaultBlind: true,
  apiBaseUrl: DEFAULT_API_BASE_URL,
  rememberApiKey: false,
};

function readPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFS;
  }
}

function readApiKey(remember: boolean): string {
  try {
    const s = sessionStorage.getItem(SESSION_API_KEY);
    if (s) return s;
    if (remember) {
      return localStorage.getItem(LOCAL_API_KEY) || "";
    }
    return "";
  } catch {
    return "";
  }
}

function readDraft(): string {
  try {
    return sessionStorage.getItem(JD_DRAFT_KEY) || "";
  } catch {
    return "";
  }
}

const initialPrefs = typeof window !== "undefined" ? readPrefs() : DEFAULT_PREFS;

let state: AppState = {
  prefs: initialPrefs,
  apiKey: typeof window !== "undefined" ? readApiKey(initialPrefs.rememberApiKey) : "",
  jdDraft: typeof window !== "undefined" ? readDraft() : "",
  uploadsByJob: {},
  sessionBlindByJob: {},
};

const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function resolveTheme(choice: ThemeChoice): "dark" | "light" {
  if (choice === "system" && typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  return choice === "light" ? "light" : "dark";
}

export function applyThemeToDocument(themeChoice: ThemeChoice, isAppRoute: boolean) {
  if (typeof document === "undefined") return;
  const resolved = isAppRoute ? resolveTheme(themeChoice) : "dark";
  document.documentElement.setAttribute("data-theme", resolved);
}

export const appActions = {
  updatePrefs(patch: Partial<Prefs>) {
    const next = { ...state.prefs, ...patch };
    state = { ...state, prefs: next };
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      if (!next.rememberApiKey) {
        localStorage.removeItem(LOCAL_API_KEY);
      } else if (state.apiKey) {
        localStorage.setItem(LOCAL_API_KEY, state.apiKey);
      }
    } catch {
      // Ignore storage quota/disabled errors.
    }
    emit();
  },

  setPauseAnimations(paused: boolean) {
    appActions.updatePrefs({ pauseAnimations: paused });
  },

  setApiKey(key: string, remember?: boolean) {
    const useRemember = remember ?? state.prefs.rememberApiKey;
    const nextPrefs = { ...state.prefs, rememberApiKey: useRemember };
    state = { ...state, apiKey: key, prefs: nextPrefs };
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(nextPrefs));
      if (key) {
        sessionStorage.setItem(SESSION_API_KEY, key);
        if (useRemember) localStorage.setItem(LOCAL_API_KEY, key);
        else localStorage.removeItem(LOCAL_API_KEY);
      } else {
        sessionStorage.removeItem(SESSION_API_KEY);
        localStorage.removeItem(LOCAL_API_KEY);
      }
    } catch {
      // Ignore storage errors.
    }
    emit();
  },

  setJdDraft(text: string) {
    state = { ...state, jdDraft: text };
    try {
      if (text) sessionStorage.setItem(JD_DRAFT_KEY, text);
      else sessionStorage.removeItem(JD_DRAFT_KEY);
    } catch {
      // Ignore storage errors.
    }
    emit();
  },

  setJobUpload(jobId: number, progress: UploadJobProgress | undefined) {
    const next = { ...state.uploadsByJob };
    if (progress) next[jobId] = progress;
    else delete next[jobId];
    state = { ...state, uploadsByJob: next };
    emit();
  },

  setJobBlind(jobId: number, blind: boolean) {
    state = {
      ...state,
      sessionBlindByJob: { ...state.sessionBlindByJob, [jobId]: blind },
    };
    emit();
  },

  clearAllLocalData() {
    try {
      localStorage.removeItem(PREFS_KEY);
      localStorage.removeItem(LOCAL_API_KEY);
      sessionStorage.removeItem(SESSION_API_KEY);
      sessionStorage.removeItem(JD_DRAFT_KEY);
      sessionStorage.removeItem("rs_intro_seen");
    } catch {
      // Ignore.
    }
    state = {
      prefs: DEFAULT_PREFS,
      apiKey: "",
      jdDraft: "",
      uploadsByJob: {},
      sessionBlindByJob: {},
    };
    emit();
  },
};

export function getAppState(): AppState {
  return state;
}

export function useAppStore<T>(selector: (s: AppState & typeof appActions) => T): T {
  const snap = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
  return selector({ ...snap, ...appActions });
}

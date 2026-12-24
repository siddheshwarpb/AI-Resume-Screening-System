import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, RefreshCw, ShieldAlert, Trash2 } from "lucide-react";

import { api } from "../../api/client";
import { appActions, useAppStore, type ThemeChoice } from "../../store/appStore";
import { MotionButton } from "../../components/ui/MotionButton";
import { useToast } from "../../components/ui/Overlays";
import { ErrorBanner, Input, Select } from "../../components/ui/Primitives";

export default function SettingsPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const prefs = useAppStore((s) => s.prefs);
  const storedKey = useAppStore((s) => s.apiKey);

  const [baseUrlInput, setBaseUrlInput] = useState(prefs.apiBaseUrl);
  const [keyInput, setKeyInput] = useState("");
  const [rememberKey, setRememberKey] = useState(prefs.rememberApiKey);
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<unknown>(null);
  const [testResult, setTestResult] = useState<string | null>(null);

  const maskedKey = storedKey
    ? `Saved (ending in ${storedKey.slice(-4)})`
    : "No key stored (dev unauthenticated mode if server has no API_KEY set)";

  const saveConnection = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedUrl = baseUrlInput.trim() || "/api";
    appActions.updatePrefs({ apiBaseUrl: cleanedUrl, rememberApiKey: rememberKey });
    if (keyInput.trim()) {
      appActions.setApiKey(keyInput.trim(), rememberKey);
      setKeyInput("");
    }
    qc.invalidateQueries();
    pushToast("Connection settings saved.", "success");
  };

  const runTest = async () => {
    setTesting(true);
    setTestError(null);
    setTestResult(null);
    try {
      const targetUrl = baseUrlInput.trim() || prefs.apiBaseUrl;
      const key = keyInput.trim() || storedKey;
      const [h, lim] = await Promise.all([
        api.health({ baseUrl: targetUrl, apiKey: key }),
        api.limits({ baseUrl: targetUrl, apiKey: key }),
      ]);
      setTestResult(
        `Connected (${h.status}). Server upload limits: max ${lim.max_batch_files} files, ${lim.max_file_size_mb} MB per file.`,
      );
    } catch (err) {
      setTestError(err);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink">Settings</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Configure API connection, default blind mode, theme, and motion preferences.
        </p>
      </div>

      <form
        onSubmit={saveConnection}
        className="rounded-panel border border-line bg-surface-1 p-5 space-y-5"
      >
        <h2 className="font-display text-base font-semibold text-ink">API connection</h2>

        <Input
          label="API base URL"
          value={baseUrlInput}
          onChange={(e) => setBaseUrlInput(e.target.value)}
          placeholder="/api or http://127.0.0.1:8000"
          hint="In local Vite development, '/api' proxies cleanly without needing CORS."
        />

        <div className="space-y-2">
          <Input
            label="Optional X-API-Key"
            type="password"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="Enter a new API key to replace the stored key"
            hint={maskedKey}
          />
          <label className="inline-flex items-center gap-2 text-xs text-ink-muted">
            <input
              type="checkbox"
              checked={rememberKey}
              onChange={(e) => {
                setRememberKey(e.target.checked);
                appActions.updatePrefs({ rememberApiKey: e.target.checked });
              }}
              className="h-4 w-4 rounded border-line accent-accent"
            />
            <span>Remember on this device (localStorage; default is sessionStorage only)</span>
          </label>
          <div className="flex items-start gap-2 rounded-control border border-line bg-surface-2 px-3 py-2 text-xs text-ink-muted">
            <ShieldAlert
              className="mt-0.5 h-4 w-4 shrink-0 text-tier-potential"
              aria-hidden="true"
            />
            <span>
              A key entered in a browser is visible to anyone using this browser session. Leave
              blank when running the backend locally without <code>API_KEY</code> configured.
            </span>
          </div>
          {storedKey && (
            <MotionButton
              type="button"
              variant="app-ghost"
              size="sm"
              onClick={() => {
                appActions.setApiKey("");
                pushToast("API key cleared from browser.", "info");
              }}
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Clear stored API key
            </MotionButton>
          )}
        </div>

        {testError ? <ErrorBanner error={testError} /> : null}
        {testResult && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-control border border-tier-strong/35 bg-tier-strong/10 px-3 py-2 text-xs text-tier-strong"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{testResult}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <MotionButton
            type="button"
            variant="app-secondary"
            size="sm"
            loading={testing}
            onClick={runTest}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Test connection
          </MotionButton>
          <MotionButton type="submit" variant="app-primary" size="sm">
            Save settings
          </MotionButton>
        </div>
      </form>

      <section className="rounded-panel border border-line bg-surface-1 p-5 space-y-5">
        <h2 className="font-display text-base font-semibold text-ink">Workspace preferences</h2>

        <Select
          label="App theme"
          value={prefs.theme}
          onChange={(e) => appActions.updatePrefs({ theme: e.target.value as ThemeChoice })}
        >
          <option value="dark">Obsidian Dark (default)</option>
          <option value="light">Light</option>
          <option value="system">Match system</option>
        </Select>

        <div className="space-y-3 pt-1">
          <label className="flex items-start gap-2.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={prefs.defaultBlind}
              onChange={(e) => appActions.updatePrefs({ defaultBlind: e.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-line accent-accent"
            />
            <span>
              <span className="font-medium">Default Blind Screening ON</span>
              <span className="block text-xs text-ink-muted">
                Hides candidate names, emails, phone numbers, and links when opening any shortlist.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={prefs.reduceMotion || prefs.pauseAnimations}
              onChange={(e) =>
                appActions.updatePrefs({
                  reduceMotion: e.target.checked,
                  pauseAnimations: e.target.checked,
                })
              }
              className="mt-0.5 h-4 w-4 rounded border-line accent-accent"
            />
            <span>
              <span className="font-medium">Reduce motion / Pause animations</span>
              <span className="block text-xs text-ink-muted">
                Stops ambient showcase animations and replaces transitions with instant updates.
              </span>
            </span>
          </label>
        </div>

        <div className="border-t border-line pt-4">
          <MotionButton
            type="button"
            variant="danger"
            size="sm"
            onClick={() => {
              appActions.clearAllLocalData();
              setBaseUrlInput("/api");
              setKeyInput("");
              setRememberKey(false);
              pushToast("All local browser settings cleared.", "info");
            }}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear all local browser data
          </MotionButton>
        </div>
      </section>
    </div>
  );
}

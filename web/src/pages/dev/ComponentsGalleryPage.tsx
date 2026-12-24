import { useState } from "react";
import { FileSearch } from "lucide-react";

import { ApiError } from "../../api/errors";
import { FIT_TIERS } from "../../config";
import { appActions, useAppStore } from "../../store/appStore";
import { RankDeltaChip, StatusBadge, TierBadge } from "../../components/ui/Badge";
import { EvidenceStrip } from "../../components/ui/EvidenceStrip";
import { MotionButton } from "../../components/ui/MotionButton";
import { Dialog, Drawer, useToast } from "../../components/ui/Overlays";
import {
  EmptyState,
  ErrorBanner,
  HealthDot,
  Input,
  Select,
  Skeleton,
  Slider,
  Tabs,
  Tooltip,
} from "../../components/ui/Primitives";

export default function ComponentsGalleryPage() {
  const theme = useAppStore((s) => s.prefs.theme);
  const { pushToast } = useToast();
  const [tab, setTab] = useState("strip");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sliderVal, setSliderVal] = useState(35);

  return (
    <div className="min-h-screen bg-canvas px-4 py-10 text-ink sm:px-8">
      <div className="mx-auto max-w-5xl space-y-10">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-ink-muted">Dev Gallery</p>
            <h1 className="mt-1 font-display text-2xl font-semibold">
              Obsidian Glass Component Primitives
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <HealthDot status="ok" />
            <MotionButton
              variant="app-secondary"
              size="sm"
              onClick={() => appActions.updatePrefs({ theme: theme === "dark" ? "light" : "dark" })}
            >
              Theme: {theme}
            </MotionButton>
          </div>
        </header>

        <section className="space-y-4">
          <h2 className="font-display text-lg font-semibold">Buttons & Badges</h2>
          <div className="flex flex-wrap items-center gap-3">
            <MotionButton variant="pill-primary" icon="arrow">
              Pill primary
            </MotionButton>
            <MotionButton variant="pill-secondary">Pill secondary</MotionButton>
            <MotionButton variant="solid-accent" hover="magnetic" ripple>
              Solid accent
            </MotionButton>
            <MotionButton variant="app-primary" icon="upload">
              Upload resumes
            </MotionButton>
            <MotionButton variant="app-secondary">Secondary</MotionButton>
            <MotionButton variant="app-ghost">Ghost</MotionButton>
            <MotionButton variant="danger">Delete job</MotionButton>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <TierBadge tier={FIT_TIERS.STRONG} />
            <TierBadge tier={FIT_TIERS.POTENTIAL} />
            <TierBadge tier={FIT_TIERS.LOW} />
            <TierBadge tier={FIT_TIERS.REVIEW} />
            <StatusBadge status="New" />
            <StatusBadge status="Shortlisted" />
            <StatusBadge status="Hold" />
            <StatusBadge status="Rejected" />
            <RankDeltaChip delta={2} />
            <RankDeltaChip delta={-1} />
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-lg font-semibold">
              EvidenceStrip (normal vs unavailable vs missing quote)
            </h2>
            <Tooltip content="Five weighted signals stacked proportionally. Hover or focus any bar segment for exact sub-score and contribution." />
          </div>
          <Tabs
            items={[
              { id: "strip", label: "Standard EvidenceStrip", badge: 5 },
              { id: "fallback", label: "Unavailable + Fallback" },
            ]}
            activeId={tab}
            onChange={setTab}
          />
          {tab === "strip" ? (
            <div className="rounded-panel border border-line bg-surface-1 p-4">
              <EvidenceStrip
                compact={false}
                breakdown={{
                  s_skills: 88,
                  s_semantic: 76,
                  s_lexical: 64,
                  s_experience: 95,
                  s_education: 100,
                  semantic_available: true,
                  matched_skills: ["FastAPI", "PostgreSQL"],
                  missing_skills: ["Kafka"],
                  knockout_flags: [],
                }}
                evidence={[
                  {
                    requirement: "FastAPI",
                    quote:
                      "Built low-latency payment webhooks in Python using FastAPI and PostgreSQL.",
                    section: "experience",
                    supports_requirement: true,
                  },
                ]}
              />
            </div>
          ) : (
            <div className="rounded-panel border border-line bg-surface-1 p-4">
              <EvidenceStrip
                compact={false}
                breakdown={{
                  s_skills: 60,
                  s_semantic: 0,
                  s_lexical: 45,
                  s_experience: 80,
                  s_education: 100,
                  semantic_available: false,
                  matched_skills: ["Python"],
                  missing_skills: ["Kubernetes"],
                  knockout_flags: [],
                }}
                evidence={[]}
                emptyRequirements={["Kubernetes"]}
              />
            </div>
          )}
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <div className="space-y-4 rounded-panel border border-line bg-surface-1 p-4">
            <Input
              label="API base URL"
              defaultValue="http://127.0.0.1:8000"
              hint="Local dev server"
            />
            <Select label="Candidate status" defaultValue="Shortlisted">
              <option value="New">New</option>
              <option value="Shortlisted">Shortlisted</option>
              <option value="Hold">Hold</option>
              <option value="Rejected">Rejected</option>
            </Select>
            <Slider
              label="Skills weight"
              value={sliderVal}
              colorVar="var(--sig-skills)"
              onChange={setSliderVal}
            />
          </div>
          <div className="space-y-4">
            <ErrorBanner
              error={
                new ApiError({
                  status: 401,
                  code: "unauthorized",
                  message: "The API key is missing or wrong. Open Settings and enter it.",
                  actionLabel: "Open Settings",
                  actionTo: "/app/settings",
                })
              }
              onRetry={() => pushToast("Retrying health check...", "info")}
            />
            <EmptyState
              icon={<FileSearch className="h-5 w-5" />}
              title="No screening runs yet"
              description="Upload resumes first, then run screening to see ranked candidates."
              action={
                <div className="flex gap-2">
                  <MotionButton size="sm" onClick={() => setDrawerOpen(true)}>
                    Open Drawer
                  </MotionButton>
                  <MotionButton
                    variant="app-secondary"
                    size="sm"
                    onClick={() => setDialogOpen(true)}
                  >
                    Open Dialog
                  </MotionButton>
                </div>
              }
            />
            <div className="space-y-2 rounded-panel border border-line bg-surface-1 p-4">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-5/6" />
            </div>
          </div>
        </section>

        <Dialog
          open={dialogOpen}
          title="Disable Blind Mode?"
          description="Names and contact details will be shown. Use only for final review."
          onClose={() => setDialogOpen(false)}
        >
          <div className="flex justify-end gap-2">
            <MotionButton variant="app-secondary" size="sm" onClick={() => setDialogOpen(false)}>
              Keep Blind
            </MotionButton>
            <MotionButton
              size="sm"
              onClick={() => {
                setDialogOpen(false);
                pushToast("Blind mode turned off for this session", "info");
              }}
            >
              Show identities
            </MotionButton>
          </div>
        </Dialog>

        <Drawer
          open={drawerOpen}
          title="Candidate #A101 · Strong Match (88.4)"
          onClose={() => setDrawerOpen(false)}
        >
          <p className="text-sm text-ink-muted">
            Drawer focus trap and Escape handling test container.
          </p>
        </Drawer>
      </div>
    </div>
  );
}

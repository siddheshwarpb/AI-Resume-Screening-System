import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "../../api/errors";
import { MotionProvider } from "../../motion/MotionProvider";
import { TierBadge } from "./Badge";
import { EvidenceStrip } from "./EvidenceStrip";
import { Dialog, Drawer, ToastProvider } from "./Overlays";
import { ErrorBanner, Input, Slider, Tabs } from "./Primitives";

function wrap(ui: React.ReactNode) {
  return (
    <MemoryRouter>
      <MotionProvider>
        <ToastProvider>{ui}</ToastProvider>
      </MotionProvider>
    </MemoryRouter>
  );
}

describe("EvidenceStrip", () => {
  it("highlights matching term inside verbatim quote and expands segment tooltip on focus", async () => {
    const user = userEvent.setup();
    render(
      wrap(
        <EvidenceStrip
          compact={false}
          breakdown={{
            s_skills: 80,
            s_semantic: 70,
            s_lexical: 60,
            s_experience: 90,
            s_education: 100,
            semantic_available: true,
            matched_skills: ["FastAPI"],
            missing_skills: [],
            knockout_flags: [],
          }}
          evidence={[
            {
              requirement: "FastAPI",
              quote: "Built production APIs with FastAPI and SQLAlchemy.",
              section: "experience",
              supports_requirement: true,
            },
          ]}
        />,
      ),
    );

    const mark = screen.getByText("FastAPI", { selector: "mark" });
    expect(mark).toBeInTheDocument();

    const firstSegment = screen.getByRole("button", { name: /Skills:/i });
    await user.click(firstSegment);
    expect(screen.getByText(/Sub-score 80\/100/i)).toBeInTheDocument();
  });

  it("shows semantic-unavailable notice and missing quote fallback cleanly", () => {
    render(
      wrap(
        <EvidenceStrip
          breakdown={{
            s_skills: 50,
            s_semantic: 0,
            s_lexical: 40,
            s_experience: 70,
            s_education: 100,
            semantic_available: false,
            matched_skills: ["Docker"],
            missing_skills: ["Terraform"],
            knockout_flags: [],
          }}
          evidence={[]}
          emptyRequirements={["Terraform"]}
        />,
      ),
    );
    expect(screen.getByText(/Semantic similarity was unavailable/i)).toBeInTheDocument();
    expect(screen.getByText(/No supporting text found/i)).toBeInTheDocument();
  });
});

describe("Interactive primitives accessibility", () => {
  it("supports keyboard Left/Right navigation in Tabs", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      wrap(
        <Tabs
          items={[
            { id: "a", label: "Shortlist" },
            { id: "b", label: "Upload" },
          ]}
          activeId="a"
          onChange={onChange}
        />,
      ),
    );
    const first = screen.getByRole("tab", { name: "Shortlist" });
    first.focus();
    await user.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenCalledWith("b");
  });

  it("ties Input label and error via aria-describedby", () => {
    render(wrap(<Input label="Job title" error="Required field" />));
    const input = screen.getByLabelText("Job title");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Required field");
  });

  it("closes Dialog and Drawer on Escape", async () => {
    const user = userEvent.setup();
    const closeDialog = vi.fn();
    const closeDrawer = vi.fn();
    render(
      wrap(
        <>
          <Dialog open title="Confirm action" onClose={closeDialog}>
            <p>Confirm body</p>
          </Dialog>
          <Drawer open title="Candidate details" onClose={closeDrawer}>
            <p>Body</p>
          </Drawer>
        </>,
      ),
    );
    await user.keyboard("{Escape}");
    expect(closeDrawer).toHaveBeenCalled();
    expect(closeDialog).toHaveBeenCalled();
  });

  it("renders TierBadge text & ErrorBanner retry button", async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    render(
      wrap(
        <>
          <TierBadge tier="Disqualified / Review" />
          <ErrorBanner
            error={
              new ApiError({
                status: 409,
                code: "conflict",
                message: "This job has no resumes yet.",
              })
            }
            onRetry={retry}
          />
          <Slider label="Skills" value={35} onChange={vi.fn()} />
        </>,
      ),
    );
    expect(screen.getByText("Disqualified / Review")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Retry/i }));
    expect(retry).toHaveBeenCalled();
  });
});

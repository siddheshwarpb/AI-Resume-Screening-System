import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { MotionProvider } from "../../motion/MotionProvider";
import LandingPage from "./LandingPage";
import { DocsPage, LegalPlaceholderPage, ResponsibleAiPage } from "./PublicPages";

function renderRoute(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <MotionProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/responsible-ai" element={<ResponsibleAiPage />} />
          <Route path="/docs" element={<DocsPage />} />
          <Route path="/privacy" element={<LegalPlaceholderPage title="Privacy Policy" />} />
          <Route path="/terms" element={<LegalPlaceholderPage title="Terms of Use" />} />
        </Routes>
      </MotionProvider>
    </MemoryRouter>,
  );
}

describe("Landing and public pages", () => {
  it("renders Sample data badge, switches How-It-Works scenes, and toggles FAQ", async () => {
    const user = userEvent.setup();
    renderRoute("/");

    expect(
      screen.getByRole("heading", {
        name: /Paste the job\. Upload the resumes\. Get a ranked shortlist you can explain\./i,
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Sample data").length).toBeGreaterThanOrEqual(2);

    // Click Step 2 workflow tab
    await user.click(screen.getByRole("tab", { name: /Upload resumes in bulk/i }));
    expect(
      screen.getByText(/Instructions removed from 1 resume during sanitization\./i),
    ).toBeInTheDocument();

    // Toggle FAQ item
    const secondFaq = screen.getByRole("button", { name: /What file types are supported\?/i });
    expect(secondFaq).toHaveAttribute("aria-expanded", "false");
    await user.click(secondFaq);
    expect(secondFaq).toHaveAttribute("aria-expanded", "true");

    // Verify Pause animations button
    const pauseBtn = screen.getByRole("button", { name: /Pause animations/i });
    await user.click(pauseBtn);
    expect(screen.getByRole("button", { name: /Resume animations/i })).toBeInTheDocument();
  });

  it("renders Draft banner on legal placeholder pages and factual disclosures on /responsible-ai", () => {
    const { unmount } = renderRoute("/privacy");
    expect(screen.getByText(/Draft: not legal advice, replace before launch/i)).toBeInTheDocument();
    unmount();

    renderRoute("/responsible-ai");
    expect(
      screen.getByText(/bias-reduction aid, not a legal compliance certification/i),
    ).toBeInTheDocument();
  });
});

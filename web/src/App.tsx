import { Suspense, lazy, useEffect } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";

import { AppTopBar } from "./components/app/WorkflowShell";
import { Skeleton } from "./components/ui/Primitives";
import LandingPage from "./pages/public/LandingPage";
import { DocsPage, LegalPlaceholderPage, ResponsibleAiPage } from "./pages/public/PublicPages";
import { applyThemeToDocument, useAppStore } from "./store/appStore";

const JobsHomePage = lazy(() => import("./pages/app/JobsHomePage"));
const NewJobPage = lazy(() => import("./pages/app/NewJobPage"));
const JobWorkspacePage = lazy(() => import("./pages/app/JobWorkspacePage"));
const SettingsPage = lazy(() => import("./pages/app/SettingsPage"));
const ComponentsGalleryPage = lazy(() => import("./pages/dev/ComponentsGalleryPage"));
const MotionLabPage = lazy(() => import("./pages/dev/MotionLabPage"));

function PageFallback() {
  return (
    <div className="mx-auto max-w-5xl p-8 space-y-4">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-32 w-full" />
    </div>
  );
}

function AppLayout() {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <AppTopBar />
      <Suspense fallback={<PageFallback />}>
        <Outlet />
      </Suspense>
    </div>
  );
}

export function App() {
  const location = useLocation();
  const theme = useAppStore((s) => s.prefs.theme);
  const isAppRoute =
    location.pathname.startsWith("/app") ||
    location.pathname === "/components" ||
    location.pathname === "/motion-lab";

  useEffect(() => {
    applyThemeToDocument(theme, isAppRoute);
  }, [theme, isAppRoute]);

  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/responsible-ai" element={<ResponsibleAiPage />} />
      <Route path="/docs" element={<DocsPage />} />
      <Route path="/privacy" element={<LegalPlaceholderPage title="Privacy Policy" />} />
      <Route path="/terms" element={<LegalPlaceholderPage title="Terms of Use" />} />

      {import.meta.env.DEV && (
        <>
          <Route
            path="/components"
            element={
              <Suspense fallback={<PageFallback />}>
                <ComponentsGalleryPage />
              </Suspense>
            }
          />
          <Route
            path="/motion-lab"
            element={
              <Suspense fallback={<PageFallback />}>
                <MotionLabPage />
              </Suspense>
            }
          />
        </>
      )}

      <Route path="/app" element={<AppLayout />}>
        <Route index element={<JobsHomePage />} />
        <Route path="jobs/new" element={<NewJobPage />} />
        <Route path="jobs/:jobId" element={<Navigate to="shortlist" replace />} />
        <Route path="jobs/:jobId/jd" element={<JobWorkspacePage step="jd" />} />
        <Route path="jobs/:jobId/requirements" element={<JobWorkspacePage step="requirements" />} />
        <Route path="jobs/:jobId/resumes" element={<JobWorkspacePage step="resumes" />} />
        <Route path="jobs/:jobId/shortlist" element={<JobWorkspacePage step="shortlist" />} />
        <Route
          path="jobs/:jobId/shortlist/:candidateId"
          element={<JobWorkspacePage step="shortlist" />}
        />
        <Route path="jobs/:jobId/compare" element={<JobWorkspacePage step="compare" />} />
        <Route path="jobs/:jobId/decide" element={<JobWorkspacePage step="decide" />} />
        <Route path="jobs/:jobId/runs" element={<JobWorkspacePage step="runs" />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;

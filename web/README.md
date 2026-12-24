# Resume Screener Web UI (`web/`)

React 18 + TypeScript + Vite front-end for the AI Resume Screening REST API (`api/`).

## 1. Prerequisites

- **Node.js** 20+ (verified on Node `v26.15.0`, npm `11.21.3`)
- Running FastAPI backend from the repository root (`uvicorn api.main:app --reload` on `127.0.0.1:8000`)

## 2. Setup & Scripts

```bash
cd web
cp .env.example .env.local   # optional; defaults to '/api' proxy in dev
npm install
```

| Command                | Purpose                                                                                 |
| :--------------------- | :-------------------------------------------------------------------------------------- |
| `npm run dev`          | Start Vite dev server at `http://localhost:5173` (proxies `/api/*` -> `127.0.0.1:8000`) |
| `npm run build`        | Type-check (`tsc -b`) and build static assets into `web/dist/`                          |
| `npm run preview`      | Preview the production `web/dist/` build locally                                        |
| `npm test`             | Run Vitest + Testing Library + MSW unit & workflow tests                                |
| `npm run typecheck`    | Run strict `tsc -b --noEmit`                                                            |
| `npm run lint`         | Run ESLint across `web/`                                                                |
| `npm run format:check` | Verify Prettier formatting                                                              |
| `npm run gen:api`      | Regenerate `src/api/schema.d.ts` from `openapi.json`                                    |
| `npm run gen:textures` | Deterministically regenerate halftone WebPs (`public/textures/`)                        |

## 3. Environment Variables

| Variable             | Default                                      | Description                                  |
| :------------------- | :------------------------------------------- | :------------------------------------------- |
| `VITE_API_BASE_URL`  | `/api` (dev), `http://127.0.0.1:8000` (prod) | FastAPI base URL used by `src/api/client.ts` |
| `VITE_DEV_API_PROXY` | `http://127.0.0.1:8000`                      | Dev proxy target inside `vite.config.ts`     |

**Optional `X-API-Key`:** If the backend sets `API_KEY`, configure the key inside `/app/settings` (stored in `sessionStorage` by default, with an opt-in checkbox to remember in `localStorage`). Never embed an API key in `.env` variables bundled into client JS.

## 4. Architecture Notes

- `src/api/client.ts` + `src/api/errors.ts`: Single typed API wrapper generated from FastAPI's OpenAPI schema, handling all HTTP/network errors (`401`, `404`, `409`, `413`, `422`, `502`, network offline) cleanly without logging response bodies.
- `src/components/ui/`: Obsidian Glass design primitives (`MotionButton`, `EvidenceStrip`, `Badge`, `Dialog`, `Drawer`, `Tabs`, `Slider`, `ToastProvider`).
- `src/components/app/`: Recruiter workflow (`WorkflowShell`, `FileDropzone`, `ShortlistTable`, `WeightsPanel`, `CandidateDrawer`, `CompareView`, `DecideExportTab`, `BlindToggle`).
- `src/components/marketing/` & `src/pages/public/`: Public showcase site (`/`, `/responsible-ai`, `/docs`, `/privacy`, `/terms`) separated cleanly from `/app/*`.

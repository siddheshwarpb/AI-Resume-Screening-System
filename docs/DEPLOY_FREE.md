# Free Cloud Deployment Guide ($0 / Month)

This guide deploys the full stack (React website + FastAPI backend + PostgreSQL database + Gemini API) using free hosting tiers only:

| Layer | Provider | Tier | Repo Config |
| :--- | :--- | :--- | :--- |
| PostgreSQL (`db`) | **Neon** | Free (`1 GB` storage, `pgvector`) | URL normalized automatically by [src/storage/database.py](../src/storage/database.py) |
| FastAPI (`api/`) | **Render** | Free Web Service (`512 MB` RAM) | [render.yaml](../render.yaml) & [Dockerfile](../Dockerfile) |
| React UI (`web/`) | **Vercel** or **Cloudflare Pages** | Free Hobby / Pages | [web/vercel.json](../web/vercel.json) & [web/public/_redirects](../web/public/_redirects) |
| AI Models | **Google AI Studio** | Free Tier (`GOOGLE_API_KEY`) | [src/utils/llm_client.py](../src/utils/llm_client.py) |

---

## Step 1 — Create Free PostgreSQL on Neon

1. Sign in at Neon (free account, no credit card) and create a project (`resume-screener`).
2. Copy the **Connection String** (looks like `postgresql://user:password@ep-xxx.neon.tech/neondb?sslmode=require`).
3. Leave it as-is — `normalize_database_url()` automatically adapts `postgresql://` and `postgres://` to `postgresql+psycopg://` for SQLAlchemy and Alembic, and `api/main.py` applies migrations (`CREATE EXTENSION IF NOT EXISTS vector` + tables) automatically on startup.

---

## Step 2 — Deploy FastAPI Backend on Render (Free Blueprint)

1. Push your latest `main` branch to GitHub.
2. In Render, click **New + -> Blueprint** and select this GitHub repository (`render.yaml` is detected automatically).
3. When prompted for environment variables:
   * `DATABASE_URL`: paste your **Neon** connection string from Step 1.
   * `GOOGLE_API_KEY`: paste your free **Google AI Studio** API key.
   * `CORS_ORIGINS`: temporarily set to `http://localhost:5173` (you will replace this with your live Vercel/Cloudflare URL in Step 4).
   * `API_KEY`: Render generates a secure random secret automatically (`generateValue: true`) because `APP_ENV=production` requires one. Copy this generated value from Render's Environment tab after creation.
4. Wait for the Docker build & deploy to go green, then note your Render URL (e.g. `https://resume-screener-api.onrender.com`) and check `/health`.

> **Free tier behavior:** Render sleeps after 15 minutes of inactivity, so the first request after an idle period takes ~30–60 seconds while the container wakes up.

---

## Step 3 — Deploy React Website on Vercel or Cloudflare Pages (Free)

### Option A: Vercel
1. Import your GitHub repository in Vercel.
2. Set **Root Directory** to `web`.
3. Confirm Build Command `npm run build` and Output Directory `dist` (`web/vercel.json` handles SPA routing automatically).
4. Add environment variable:
   * `VITE_API_BASE_URL` = `https://<your-render-service>.onrender.com` (no trailing slash).
5. Deploy and note your live site URL (e.g. `https://your-app.vercel.app`).

### Option B: Cloudflare Pages
1. Connect your GitHub repository in Cloudflare Workers & Pages -> **Create Pages**.
2. Set **Root directory** to `web`, Build command `npm run build`, Build output directory `dist` (`web/public/_redirects` handles SPA routing automatically).
3. Add environment variable `VITE_API_BASE_URL` = `https://<your-render-service>.onrender.com`.
4. Deploy and copy your `https://<project>.pages.dev` URL.

---

## Step 4 — Connect Frontend & Backend (`CORS_ORIGINS` + `API_KEY`)

1. Open Render -> your `resume-screener-api` service -> **Environment**.
2. Set `CORS_ORIGINS` to your exact frontend origin (e.g. `https://your-app.vercel.app`, no trailing slash). Save changes so Render restarts once.
3. Open your deployed site (`/app/settings`), paste the `API_KEY` created by Render in Step 2, click **Save settings**, then click **Test connection**. It should report `Connected (ok)`.

---

## Step 5 — Important Privacy & Free-Tier Notes

* **Free Gemini tier privacy:** Per Google's terms, requests sent via Google AI Studio's free tier may be used to improve Google products. Use synthetic/anonymized resumes for demos; attach a Google Cloud billing account if handling confidential applicant data.
* **Legal pages:** Replace the draft banners in `/privacy` and `/terms` before sharing with external users.
* **Quota caching:** Extraction and embedding results are cached by SHA-256 hash inside Postgres (`cache_entries`), so re-ranking weights makes `0` Gemini calls.

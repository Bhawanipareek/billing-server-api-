# Billingserver API

Cloud-ready backend API for **Billingserver** (Hotel & Restaurant POS, KOT/KDS, Inventory, Billing, Hotel PMS, Reports, Mobile & Tablet Order Terminals).

- **Stack:** Node.js 20+, TypeScript, Express, Socket.IO, Supabase PostgreSQL, Cloudinary
- **Health Check:** `GET /health` → `200 { "status": "ok", "timestamp": "..." }`
- **API Base Path:** `/api/v1`

---

## Required Environment Variables

Configure these in your cloud provider's secret manager (never commit `.env` to Git):

| Variable | Description | Example |
|---|---|---|
| `NODE_ENV` | Runtime environment | `production` |
| `PORT` | HTTP server port | `4000` |
| `API_BASE_URL` | Public base URL of this API | `https://billingserver-api.onrender.com/api/v1` |
| `CORS_ORIGINS` | Comma-separated allowed origins (or `*`) | `https://app.billingserver.com,http://localhost:3000` |
| `SUPABASE_URL` | Supabase project URL | `https://<ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | Supabase anon key | `eyJ...` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key | `eyJ...` |
| `JWT_ACCESS_SECRET` | 64-char random hex secret | `<generate-random-hex>` |
| `JWT_REFRESH_SECRET` | 64-char random hex secret | `<generate-random-hex>` |
| `IMPERSONATION_JWT_SECRET` | 64-char random hex secret | `<generate-random-hex>` |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name | `<your-cloud-name>` |
| `CLOUDINARY_API_KEY` | Cloudinary API key | `<your-api-key>` |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret | `<your-api-secret>` |
| `CLOUDINARY_ROOT_FOLDER` | Root Cloudinary upload folder | `billing_server` |

---

## Deploy on Render (1-Click Blueprint)

1. Push this repository to GitHub.
2. In the [Render Dashboard](https://dashboard.render.com/), click **New + → Blueprint** and select this repository.
3. Render automatically reads `render.yaml`:
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
4. Fill in all `sync: false` environment variables (Supabase, JWT secrets, Cloudinary, `API_BASE_URL`, `CORS_ORIGINS`) and click **Apply**.

---

## Deploy on Railway

1. In the [Railway Dashboard](https://railway.app/), click **New Project → Deploy from GitHub Repo** and select this repository.
2. Railway automatically detects either `Dockerfile` or Node.js (`npm install && npm run build` / `npm start`).
3. Add all required environment variables under **Variables** and expose port `4000` (Railway injects `PORT` automatically).

---

## Deploy with Docker

```bash
docker build -t billingserver-api .
docker run -p 4000:4000 --env-file .env billingserver-api
```

---

## Local Development & Verification

```bash
cp .env.example services/api/.env
# Fill in your Supabase and Cloudinary credentials in services/api/.env

npm install
npm run build
npm run verify:cloudinary
npm start
```

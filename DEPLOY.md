# Rojgar Result Job — Go-Live Guide (one-time, ~20 minutes)

Cost: **₹0/month** on free tiers (Cloudflare Workers Free + R2 Free 10 GB + GitHub Free).
Static pages are served from Cloudflare's CDN with unlimited free traffic. The Worker only runs for admin, contact form, preview and the daily cron.

## How it works
```
Admin panel (/admin) ──Publish──▶ Worker API ──1 commit──▶ GitHub repo (src/content/*.json)
                                                                │ push
                                                                ▼
                                             Cloudflare Workers Builds: astro build → deploy (~1 min)
PDF/image uploads ──▶ Worker ──▶ R2 bucket (media.rojgarresultjob.com)
Daily cron 00:30 IST ──▶ delete posts past expiry+retention (+ their R2 files) ──▶ commit ──▶ rebuild
```
Every change is a git commit → full history, free backup, one-click undo (revert) on GitHub.

## 1. GitHub
1. Create a **private** repo, e.g. `rojgarresultjob.com`, and push this project.
2. Create a **fine-grained token**: GitHub → Settings → Developer settings → Fine-grained tokens →
   only this repo → Permissions: **Contents: Read & write**, **Checks: Read**. Copy it.
3. In `wrangler.jsonc` set `"GITHUB_REPO": "<your-user>/rojgarresultjob.com"`.

## 2. Cloudflare
1. Add domain `rojgarresultjob.com` to Cloudflare (free plan) and point nameservers.
2. **R2** → Create bucket `rojgarresultjob-media` → Settings → Custom domain → `media.rojgarresultjob.com`.
3. **Workers & Pages** → Create → Import a repository → pick the GitHub repo.
   - Build command: `npm run build` · Deploy command: `npx wrangler deploy`
4. Worker → Settings → **Variables and Secrets** (type: Secret):
   - `ADMIN_PASSWORD` — long password for /admin
   - `SESSION_SECRET` — any random 40+ characters
   - `GITHUB_TOKEN` — token from step 1.2
5. Worker → Settings → Domains & Routes → add `rojgarresultjob.com` and `www.rojgarresultjob.com`.
6. (Recommended, free) **Zero Trust → Access** → protect `rojgarresultjob.com/admin*` with your email (OTP login) — second lock in front of the password.
7. (Free) **Web Analytics** → add site → copy token → paste in Admin → Settings.

## 3. Use it
- Go to `https://rojgarresultjob.com/admin` → login → **+ New Latest Job** → fill template (guide text in every box) → **Save** → **Publish**.
- You can save many posts, then press **Publish once** (one rebuild for all).
- Logo: replace `public/favicon.png` and the `Logo.astro` component when ready.

## Local development
```
npm install
astro dev --background        # http://localhost:4321  and  /admin (no login in dev; saves to local files)
npm run seed                  # regenerate demo posts
```
Delete demo posts from Admin → Posts (select all → Delete → Publish) before going live.

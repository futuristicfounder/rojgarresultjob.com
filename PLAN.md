# Rojgar Result Job – Build Plan

> **Update (built):** Supabase dropped (free tier pauses after 7 days idle). Final stack = static Astro on Cloudflare Workers
> + content as JSON in GitHub (admin commits → auto rebuild) + R2 for files + daily cron. Hindi via Google Translate toggle.
> See DEPLOY.md.

## 1. Structure learned from screenshots (layout only, no UI copy)
- Header band (logo + site name) → nav strip (Home, Latest Jobs, Admit Card, Result, Answer Key, Syllabus + search).
- Home: top alert banner → breaking-news ticker → Telegram/WhatsApp buttons → 8 "hot link" boxes (2x4) → 4-column grid of category boxes (title bar + "View All" + ~20 link rows, latest date under job rows) → footer.
- Category page: H1 + intro text, list of rows (title + "Last Date" chip), sidebar (search, Today Highlights, Important Links, social icons).
- Post page: title, date/author, tags, short description, then stacked tables: Overview, Important Dates, Fees, Age Limit, Vacancy/Eligibility, Important Links (Apply/Notification/Syllabus/Official), FAQ, banner image, Related Posts. Footer: Important Links / Follow Us / Connect With Us.
- Competitor rojgarresult.com: categories incl. Admission, Sarkari Yojana, Upcoming (you asked only 5 + Home – we follow you).

## 2. Our 5 categories + templates (admin fills a form, page auto-renders)
| Category | Template blocks (each has guide text/placeholder) |
|---|---|
| Latest Job | Title, short desc, Overview table, Important Dates, Fees, Age Limit, Vacancy table, Eligibility, Selection, Links, FAQ, Banner, Related |
| Admit Card | Title, short desc, Overview, Dates (exam/admit), How to download (steps), Links, FAQ |
| Result | Title, short desc, Overview, Dates, Cut-off / Marks table, How to check (steps), Links, FAQ |
| Answer Key | Title, short desc, Overview, Dates (objection window), Objection fee, How to check, Links, FAQ |
| Syllabus | Title, short desc, Overview, Exam pattern table, Subject-wise syllabus (accordion), PDF link, FAQ |
Common: SEO title/desc, slug, tags, publish date, **expiry date**, featured flag (puts it in Home hot boxes), pin to ticker, doc attachments (R2), FAQ builder (add/remove Q&A, auto FAQ JSON-LD), custom extra tables/boxes/buttons.

## 3. Architecture (fast + cheap + static)
- **Astro 7 static output** on **Cloudflare Pages**. Tailwind 4. Zero JS by default; islands only for search/theme/ticker/admin.
- **Supabase**: Postgres (posts, sections JSON, faqs, links, settings, pages, analytics), Auth (admin login), RLS.
- **Cloudflare R2**: PDFs/images/banners via presigned upload from admin.
- **Publish flow**: admin saves → Supabase → Cloudflare Pages deploy hook (debounced) → static rebuild (~1 min). Home/category pages pre-rendered; search = prebuilt JSON index (Pagefind) – no server cost.
- **Admin** `/admin` (noindex, Supabase auth, optional 2FA): dashboard, post CRUD with live preview, templates, duplicate-as-new, bulk actions, media library (R2), homepage box manager (reorder/rename/add boxes, hot links, ticker, alert banner, Telegram/WhatsApp URLs), static pages editor, menu/footer links, SEO per post, settings (site name/logo/socials), analytics view, trash/restore, draft + scheduled publish.
- **Analytics**: Cloudflare Web Analytics (free, privacy-friendly) + per-post view counter in Supabase → top posts in dashboard.

## 4. Auto-delete (better version)
1. Expiry date passes → post **archived** (hidden from lists/sitemap, URL returns a friendly "expired – see latest" page, not a dead 404 → keeps SEO).
2. Retention per category (editable): Job = expiry + 7d, Admit Card = +14d, Result/Answer Key = +60d, Syllabus = never auto-expire (evergreen, reused every year).
3. After retention → **hard delete** row + R2 files by nightly `pg_cron` + Worker; rebuild site. DB stays tiny.
4. Admin sees "expiring soon" list and can extend with one click.

## 5. Ideas to beat the competitor
- Real fast (static, <1s), clean mobile, no popup-ad clutter, Lighthouse 95+.
- Dark/light mode, installable PWA, "Save job" bookmarks (localStorage), filters by state/qualification/last-date, "Last date in N days" countdown + closing-soon badge.
- Web push / Telegram auto-post on publish (admin toggle), share buttons, print-friendly view.
- Auto "Related posts" + auto cross-links (Job → its Admit Card/Result/Syllabus by shared tag).
- Per-post FAQ schema + JobPosting schema → rich Google results.
- Broken-link checker in admin, duplicate-post warning, link click tracking.

## 6. Look & feel
- Layout per DESIGN.md: Geist/Inter, tight display tracking, mono eyebrows, hairline cards, pill CTAs + 6px nav buttons, whisper shadows.
- Palette overridden per your rule: **pale maroon** (ink/primary ~#7A2E3A, soft #F3E3E5) + **pale yellow** (canvas/accent ~#FFF6D6, #F5E6A8). Hero mesh gradient in maroon→yellow tones. Dark mode = deep maroon-black with same accents. Others only for status (success/error).
- Motion: hero mesh drift, text reveal/stagger on scroll, ticker marquee, card lift on hover, animated count-up stats, page transitions (Astro view transitions), all with `prefers-reduced-motion` fallback.
- "hyperframe css" – not a known library to me; I'll use CSS scroll-driven animations + view transitions unless you share a link.

## 7. Other pages
About, Contact (form → Supabase/Worker), Privacy, Terms, 404, 500, robots.txt, sitemap (@astrojs/sitemap + expired excluded), RSS, web manifest.

## 8. Build order
1. Tokens/theme/layout/header/footer/dark mode → 2. Home + category + post templates (sample data) → 3. Static/error pages, SEO files → 4. Supabase schema + RLS + expiry job → 5. Admin panel + R2 upload + deploy hook → 6. Search, analytics, polish, Lighthouse.

## Questions before I start
1. OK with Supabase + R2 + Cloudflare Pages exactly as above?
2. Retention days in §4 OK?
3. Language: English only, or Hindi too?
4. Logo/Telegram/WhatsApp URLs available now? (else placeholders)

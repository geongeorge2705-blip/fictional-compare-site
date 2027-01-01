# fictional v4.2.0 — Live Real-Data & Autonomous Growth Guide ($0/month)

This guide explains how **https://fictional.cloud.run** pulls **real live data** from 5 free zero-key public APIs, refreshes daily & deeply every week, and grows virally at **$0/month**.

## 1. Real Live Data Sources (Zero API Keys, $0/month)

| Source | Endpoint | What It Powers |
| --- | --- | --- |
| **Wikimedia Per-Article Pageviews** | `wikimedia.org/api/rest_v1/metrics/pageviews/per-article/...` | Real 7-day reader counts & momentum % for 20 tracked icons (`Doctor Doom`, `Superman`, `Goku`, etc.) |
| **Wikimedia Global Top Read** | `wikimedia.org/api/rest_v1/metrics/pageviews/top/...` | Real daily viral fiction spikes across ALL of English Wikipedia (e.g., `Avengers: Doomsday`, `Spider-Man: Brand New Day`) |
| **AniList GraphQL API** | `graphql.anilist.co` | Live Top 10 anime/manga characters by community favorites |
| **Hacker News Algolia API** | `hn.algolia.com/api/v1/search` | Top superhero & anime community stories with live point counts |
| **Wikipedia Featured Feed** | `en.wikipedia.org/api/rest_v1/feed/featured/...` | Daily featured article signal |

A verified snapshot is bundled at `data/live-pulse.json` so Cloud Run cold starts serve **real populated data from millisecond 0**, while `server.js` runs non-blocking **daily (24h)** and **weekly deep (7d)** refreshes automatically in-process.

## 2. Live Growth, RSS & Alert Endpoints

- **RSS 2.0 Feed:** `https://fictional.cloud.run/feed.xml` — auto-updates daily with Matchup of the Day, Fact of the Day, and Live Auto-Facts. Plug directly into RSS readers or free IFTTT/social autoposters.
- **Growth & Status Report JSON:** `https://fictional.cloud.run/api/v1/status/report` — catalog totals, SEO URL count (`1,758`), live source health, highlights, and automation schedule.
- **Live Pulse API:** `https://fictional.cloud.run/api/v1/pulse` — full JSON payload powering the **Live Multiverse Pulse** UI.
- **Viral Challenge Loop:** The **⚔ Challenge** button creates deep links like `/clash/superman-vs-goku?pick=Superman&ref=challenge`, triggering an incoming challenge banner for recipients.

## 3. Free Automated GitHub Actions (Daily + Weekly Deep)

Once you connect a GitHub repository and push `/home/antigravity/fictional-site/`:

- **Daily (`06:00 UTC`):** `.github/workflows/free-daily-check.yml` — runs `npm run sync:live`, `npm run validate`, `npm test`, live endpoint checks, writes a **Daily Growth & Status Report** to `$GITHUB_STEP_SUMMARY`, optionally posts to a free webhook if you set secret `ALERT_WEBHOOK_URL`, and commits refreshed `data/live-pulse.json`.
- **Weekly Deep (`Sundays 04:00 UTC`):** `.github/workflows/weekly-deep-update.yml` — runs `npm run sync:weekly` (all 20 tracked characters), regenerates `sitemap.xml`, bumps `sw.js` cache, validates, tests, writes a **Weekly Deep Update Report**, and commits cleanly.

## 4. Honest Note on Autonomous AI vs. Scheduled Automation

The AI assistant inside this chat only runs when you send a message — it cannot wake up independently or message you unprompted after the chat closes. Everything above uses **real, deterministic code** (`server.js` timers, bundled live snapshots, RSS feed, and free GitHub Actions cron) so the website genuinely updates daily and weekly forever at **$0/month** with zero manual instructions.

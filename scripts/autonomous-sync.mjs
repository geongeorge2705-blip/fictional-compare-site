import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.join(ROOT, "src", "data");
const OUT_FILE = path.join(OUT_DIR, "daily-pulse.json");

async function safeFetchJson(url, timeoutMs = 4500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "fictional-zero-cost-sync/4.1 (+https://fictional.cloud.run)" }
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const now = new Date();
  const dateKey = now.toISOString().slice(0, 10);
  const [y, m, d] = dateKey.split("-");

  const [hnData, wikiData] = await Promise.all([
    safeFetchJson("https://hn.algolia.com/api/v1/search?query=superhero%20OR%20anime%20OR%20comics&tags=story&hitsPerPage=8"),
    safeFetchJson(`https://en.wikipedia.org/api/rest_v1/feed/featured/${y}/${m}/${d}`)
  ]);

  const hnStories = (hnData?.hits || [])
    .filter((h) => h.title && h.url)
    .slice(0, 6)
    .map((h) => ({ title: h.title, url: h.url, points: h.points || 0, source: "Hacker News Algolia (Free API)" }));

  const wikiFeatured = wikiData?.tfa
    ? { title: wikiData.tfa.titles?.normalized || wikiData.tfa.title, extract: wikiData.tfa.extract, url: wikiData.tfa.content_urls?.desktop?.page }
    : null;

  const payload = {
    version: "4.1.0",
    cost: "$0/month (zero API keys)",
    date: dateKey,
    refreshedAt: now.toISOString(),
    sources: {
      hnAlgolia: hnStories.length > 0 ? "live" : "fallback",
      wikipediaFeatured: wikiFeatured ? "live" : "fallback"
    },
    hnStories,
    wikiFeatured
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log(`Saved ${OUT_FILE} (HN=${hnStories.length}, WikiTFA=${Boolean(wikiFeatured)})`);
}

main();

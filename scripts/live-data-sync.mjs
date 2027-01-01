import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.join(ROOT, "data");
const OUT_FILE = path.join(OUT_DIR, "live-pulse.json");
const MODE = process.argv.includes("--weekly") ? "weekly-deep" : "daily-live";
const BASE_URL = "https://fictional.cloud.run";
const UA = "fictional-live-sync/4.2 (+https://fictional.cloud.run)";

// 20 iconic characters mapped to exact Wikipedia article titles for real 7-day pageview tracking
const TRACKED_WIKI_CHARS = [
  { name: "Superman", uni: "DC", article: "Superman" },
  { name: "Batman", uni: "DC", article: "Batman" },
  { name: "Spider-Man", uni: "Marvel", article: "Spider-Man" },
  { name: "Iron Man", uni: "Marvel", article: "Iron_Man" },
  { name: "Thor", uni: "Marvel", article: "Thor_(Marvel_Comics)" },
  { name: "Wonder Woman", uni: "DC", article: "Wonder_Woman" },
  { name: "Hulk", uni: "Marvel", article: "Hulk" },
  { name: "Deadpool", uni: "Marvel", article: "Deadpool" },
  { name: "Wolverine", uni: "Marvel", article: "Wolverine_(character)" },
  { name: "Doctor Doom", uni: "Marvel", article: "Doctor_Doom" },
  { name: "Thanos", uni: "Marvel", article: "Thanos" },
  { name: "Darth Vader", uni: "Star Wars", article: "Darth_Vader" },
  { name: "Goku", uni: "Anime & Manga", article: "Goku" },
  { name: "Naruto Uzumaki", uni: "Anime & Manga", article: "Naruto_Uzumaki" },
  { name: "Monkey D. Luffy", uni: "Anime & Manga", article: "Monkey_D._Luffy" },
  { name: "Saitama", uni: "Anime & Manga", article: "Saitama_(One-Punch_Man)" },
  { name: "Gojo Satoru", uni: "Anime & Manga", article: "Satoru_Gojo" },
  { name: "Kratos", uni: "Gaming", article: "Kratos_(God_of_War)" },
  { name: "Master Chief", uni: "Gaming", article: "Master_Chief_(Halo)" },
  { name: "Gandalf", uni: "Middle-earth", article: "Gandalf" }
];

const POP_CULTURE_KEYWORDS = [
  "avengers", "doomsday", "marvel", "dc_comics", "dc_universe", "justice_league", "batman", "superman", "spider-man", "spider",
  "iron_man", "thor", "hulk", "x-men", "deadpool", "wolverine", "joker", "harley_quinn",
  "star_wars", "jedi", "darth", "mandalorian", "anime", "manga", "one_piece", "naruto",
  "dragon_ball", "goku", "jujutsu", "attack_on_titan", "demon_slayer", "chainsaw",
  "bleach", "solo_leveling", "god_of_war", "halo", "zelda", "elden_ring", "harry_potter",
  "lord_of_the_rings", "stranger_things", "the_boys", "invincible", "arcane", "godzilla",
  "superhero", "doctor_doom", "fantastic_four", "thunderbolts", "secret_wars"
];

function fmtYMD(dateObj) {
  return dateObj.toISOString().slice(0, 10).replace(/-/g, "");
}

function fmtSlashDate(dateObj) {
  return dateObj.toISOString().slice(0, 10).replace(/-/g, "/");
}

async function safeFetchJson(url, opts = {}, timeoutMs = 7000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...opts,
      signal: ctrl.signal,
      headers: { "User-Agent": UA, ...(opts.headers || {}) }
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}`, data: null };
    return { ok: true, error: null, data: await res.json() };
  } catch (err) {
    return { ok: false, error: err?.name === "AbortError" ? "timeout" : String(err?.cause?.code || err?.message || "fetch_error"), data: null };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWikiPageviews(startStr, endStr) {
  const pool = MODE === "weekly-deep" ? TRACKED_WIKI_CHARS : TRACKED_WIKI_CHARS.slice(0, 12);
  const results = [];
  let errors = 0;
  // Fetch in small polite batches of 5
  for (let i = 0; i < pool.length; i += 5) {
    const slice = pool.slice(i, i + 5);
    const batch = await Promise.all(slice.map(async (c) => {
      const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(c.article)}/daily/${startStr}/${endStr}`;
      const r = await safeFetchJson(url, {}, 6500);
      if (!r.ok || !Array.isArray(r.data?.items) || !r.data.items.length) {
        errors++;
        return null;
      }
      const items = r.data.items;
      const totalViews = items.reduce((s, x) => s + (Number(x.views) || 0), 0);
      const lastDay = items[items.length - 1];
      const firstHalf = items.slice(0, Math.floor(items.length / 2)).reduce((s, x) => s + (x.views || 0), 0);
      const secondHalf = items.slice(Math.floor(items.length / 2)).reduce((s, x) => s + (x.views || 0), 0);
      const trendPct = firstHalf > 0 ? Math.round(((secondHalf - firstHalf) / firstHalf) * 100) : 0;
      return {
        name: c.name,
        universe: c.uni,
        article: c.article,
        views7d: totalViews,
        latestDaily: lastDay?.views || 0,
        latestDate: lastDay?.timestamp ? `${lastDay.timestamp.slice(0, 4)}-${lastDay.timestamp.slice(4, 6)}-${lastDay.timestamp.slice(6, 8)}` : null,
        trendPct,
        wikiUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(c.article)}`
      };
    }));
    for (const item of batch) if (item) results.push(item);
  }
  results.sort((a, b) => b.views7d - a.views7d);
  return { results, status: results.length > 0 ? "live" : "fallback", errors };
}

async function fetchWikiTopSpikes(yestDate) {
  const pathDate = fmtSlashDate(yestDate);
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${pathDate}`;
  const r = await safeFetchJson(url, {}, 7500);
  if (!r.ok || !Array.isArray(r.data?.items?.[0]?.articles)) {
    return { spikes: [], status: "fallback", error: r.error || "no_items" };
  }
  const articles = r.data.items[0].articles;
  const spikes = [];
  for (const a of articles) {
    const lower = String(a.article || "").toLowerCase();
    if (lower.startsWith("special:") || lower.startsWith("wikipedia:") || lower === "main_page") continue;
    const matched = POP_CULTURE_KEYWORDS.some((kw) => {
      if (kw === "thor") return /(^|[_(\-])thor([_)\-]|$)/.test(lower);
      return lower.includes(kw);
    });
    if (matched) {
      spikes.push({
        title: a.article.replace(/_/g, " "),
        article: a.article,
        views: a.views,
        wikiRank: a.rank,
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(a.article)}`
      });
      if (spikes.length >= 8) break;
    }
  }
  return { spikes, status: "live", error: null };
}

async function fetchAniListTop() {
  const query = `{ Page(page:1, perPage:10) { characters(sort:FAVOURITES_DESC) { name { full } favourites siteUrl image { medium } media(sort:POPULARITY_DESC, perPage:1) { nodes { title { english romaji } } } } } }`;
  const r = await safeFetchJson("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify({ query })
  }, 7500);
  const chars = r.data?.data?.Page?.characters;
  if (!r.ok || !Array.isArray(chars) || !chars.length) {
    return { items: [], status: "fallback", error: r.error || "empty" };
  }
  return {
    status: "live",
    error: null,
    items: chars.map((c) => ({
      name: c.name?.full || "Unknown",
      favorites: c.favourites || 0,
      series: c.media?.nodes?.[0]?.title?.english || c.media?.nodes?.[0]?.title?.romaji || "Anime & Manga",
      url: c.siteUrl || null
    }))
  };
}

async function fetchHnStories() {
  const [r1, r2] = await Promise.all([
    safeFetchJson("https://hn.algolia.com/api/v1/search?query=superhero&tags=story&hitsPerPage=8", {}, 7000),
    safeFetchJson("https://hn.algolia.com/api/v1/search?query=anime&tags=story&hitsPerPage=8", {}, 7000)
  ]);
  const combined = [...(r1.data?.hits || []), ...(r2.data?.hits || [])];
  const seen = new Set();
  const stories = [];
  for (const h of combined) {
    if (!h.title || !h.objectID || seen.has(h.objectID)) continue;
    if (/anime\.?js|superhero\.?js/i.test(h.title)) continue;
    seen.add(h.objectID);
    stories.push({
      title: h.title,
      url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
      points: h.points || 0,
      createdAt: h.created_at || null,
      source: "Hacker News Algolia"
    });
  }
  stories.sort((a, b) => b.points - a.points);
  return {
    stories: stories.slice(0, 6),
    status: stories.length > 0 ? "live" : "fallback",
    error: stories.length > 0 ? null : (r1.error || r2.error || "empty")
  };
}

async function fetchWikiFeatured(todayDate) {
  const pathDate = fmtSlashDate(todayDate);
  const r = await safeFetchJson(`https://en.wikipedia.org/api/rest_v1/feed/featured/${pathDate}`, {}, 7000);
  const tfa = r.data?.tfa;
  if (!r.ok || !tfa) return { item: null, status: "fallback", error: r.error || "empty" };
  return {
    status: "live",
    error: null,
    item: {
      title: tfa.titles?.normalized || tfa.title,
      extract: String(tfa.extract || "").slice(0, 280),
      url: tfa.content_urls?.desktop?.page || null
    }
  };
}

function buildLiveFacts(dateKey, wikiLeaderboard, wikiSpikes, aniList) {
  const facts = [];
  if (wikiLeaderboard[0]) {
    const top = wikiLeaderboard[0];
    facts.push({
      source: "Wikimedia Pageviews (Live)",
      tag: "Popularity",
      text: `${top.name} (${top.universe}) leads tracked Wikipedia interest with ${top.views7d.toLocaleString("en-US")} reads over the last 7 days (${top.latestDaily.toLocaleString("en-US")} on ${top.latestDate || dateKey}).`
    });
  }
  if (wikiSpikes[0]) {
    const s = wikiSpikes[0];
    facts.push({
      source: "Wikipedia Global Top Read",
      tag: "Viral Spike",
      text: `${s.title} surged to #${s.wikiRank} across ALL of English Wikipedia with ${s.views.toLocaleString("en-US")} reads in a single day.`
    });
  }
  if (aniList[0]) {
    const a = aniList[0];
    facts.push({
      source: "AniList GraphQL (Live)",
      tag: "Anime",
      text: `${a.name} (${a.series}) holds #1 among live AniList community favorites with ${a.favorites.toLocaleString("en-US")} votes.`
    });
  }
  const riser = [...wikiLeaderboard].sort((x, y) => y.trendPct - x.trendPct)[0];
  if (riser && riser.trendPct > 0) {
    facts.push({
      source: "Wikimedia 7-Day Momentum",
      tag: "Rising Fast",
      text: `${riser.name} is climbing fastest among tracked icons (+${riser.trendPct}% Wikipedia reader momentum this week).`
    });
  }
  return facts;
}

async function main() {
  const now = new Date();
  const dateKey = now.toISOString().slice(0, 10);
  const yest = new Date(now.getTime() - 86400000);
  const weekAgo = new Date(now.getTime() - 7 * 86400000);

  const [pv, spikes, ani, hn, feat] = await Promise.all([
    fetchWikiPageviews(fmtYMD(weekAgo), fmtYMD(yest)),
    fetchWikiTopSpikes(yest),
    fetchAniListTop(),
    fetchHnStories(),
    fetchWikiFeatured(now)
  ]);

  let prev = null;
  if (fs.existsSync(OUT_FILE)) {
    try { prev = JSON.parse(fs.readFileSync(OUT_FILE, "utf8")); } catch {}
  }

  const pvMap = new Map((prev?.wikiLeaderboard || []).map((c) => [c.name, c]));
  for (const item of pv.results) pvMap.set(item.name, item);
  const wikiLeaderboard = [...pvMap.values()].sort((a, b) => (b.views7d || 0) - (a.views7d || 0));
  const wikiSpikes = spikes.spikes.length > 0 ? spikes.spikes : (prev?.wikiSpikes || []);
  const aniListTop = ani.items.length > 0 ? ani.items : (prev?.aniListTop || []);
  const hnStories = hn.stories.length > 0 ? hn.stories : (prev?.hnStories || []);
  const wikiFeatured = feat.item || prev?.wikiFeatured || null;

  const liveFacts = buildLiveFacts(dateKey, wikiLeaderboard, wikiSpikes, aniListTop);
  const nextDaily = new Date(`${dateKey}T00:00:00Z`).getTime() + 86400000;
  const daysToSunday = (7 - now.getUTCDay()) || 7;
  const nextWeekly = new Date(`${dateKey}T04:00:00Z`).getTime() + daysToSunday * 86400000;

  const payload = {
    version: "4.4.0",
    mode: MODE,
    cost: "$0/month (zero paid API keys)",
    date: dateKey,
    refreshedAt: now.toISOString(),
    nextDailyUtc: new Date(nextDaily).toISOString(),
    nextWeeklyDeepUtc: new Date(nextWeekly).toISOString(),
    lastWeeklyDeepAt: MODE === "weekly-deep" ? now.toISOString() : (prev?.lastWeeklyDeepAt || now.toISOString()),
    coordinatedWith: prev?.coordinatedWith || "OpenCode (opencode/deepseek-v4.1-flash-free)",
    dailyHighlight: prev?.dailyHighlight || null,
    githubDatasets: prev?.githubDatasets || null,
    sources: {
      wikimediaPageviews: { status: pv.status, count: wikiLeaderboard.length, errors: pv.errors },
      wikimediaTopSpikes: { status: spikes.status, count: wikiSpikes.length, error: spikes.error },
      aniListGraphQL: { status: ani.status, count: aniListTop.length, error: ani.error },
      hnAlgolia: { status: hn.status, count: hnStories.length, error: hn.error },
      wikipediaFeatured: { status: feat.status, error: feat.error }
    },
    liveFacts,
    wikiLeaderboard: wikiLeaderboard.slice(0, 20),
    wikiSpikes: wikiSpikes.slice(0, 8),
    aniListTop: aniListTop.slice(0, 10),
    hnStories: hnStories.slice(0, 6),
    wikiFeatured,
    baseUrl: BASE_URL
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log(
    `[fictional sync:${MODE}] Saved ${OUT_FILE} | ` +
    `WikiPV=${wikiLeaderboard.length} (${pv.status}), ` +
    `Spikes=${wikiSpikes.length} (${spikes.status}), ` +
    `AniList=${aniListTop.length} (${ani.status}), ` +
    `HN=${hnStories.length} (${hn.status}), ` +
    `Facts=${liveFacts.length}`
  );
}

main();

const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");

const PORT = Number(process.env.PORT) || 8080;
const BASE_URL = "https://fictional.cloud.run";
const BUILD_VERSION = "4.4.0";
const BUILD_ID = "antigravity-opencode-gh-v4.4";
const STARTED_AT = Date.now();
const DAILY_MS = 24 * 60 * 60 * 1000;
const WEEKLY_MS = 7 * DAILY_MS;
const UA = `fictional-live/${BUILD_VERSION} (+${BASE_URL})`;

function loadAsset(name, contentType, cacheControl, compress = false) {
  const buf = fs.readFileSync(path.join(__dirname, name));
  const etag = `"${crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16)}"`;
  const asset = { buf, etag, contentType, cacheControl, gz: null, br: null };
  if (compress) {
    asset.gz = zlib.gzipSync(buf, { level: 9 });
    asset.br = zlib.brotliCompressSync(buf, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 }
    });
  }
  return asset;
}

const INDEX = loadAsset("index.html", "text/html; charset=utf-8", "public, max-age=600, must-revalidate", true);
const INDEX_STR = INDEX.buf.toString("utf8");
const SW_JS = loadAsset("sw.js", "application/javascript; charset=utf-8", "no-cache, no-store, must-revalidate", true);
const MANIFEST = loadAsset("manifest.webmanifest", "application/manifest+json; charset=utf-8", "public, max-age=86400", true);
const OG_IMAGE = loadAsset("og-image.jpg", "image/jpeg", "public, max-age=604800, stale-while-revalidate=2592000");
const HERO_ART_JPG = loadAsset("hero-art.jpg", "image/jpeg", "public, max-age=604800, stale-while-revalidate=2592000");
const HERO_ART_WEBP = loadAsset("hero-art.webp", "image/webp", "public, max-age=604800, stale-while-revalidate=2592000");
const HERO_ART_SM_WEBP = loadAsset("hero-art-sm.webp", "image/webp", "public, max-age=604800, stale-while-revalidate=2592000");
const HERO_ART_AVIF = loadAsset("hero-art.avif", "image/avif", "public, max-age=604800, stale-while-revalidate=2592000");
const HERO_ART_SM_AVIF = loadAsset("hero-art-sm.avif", "image/avif", "public, max-age=604800, stale-while-revalidate=2592000");
const ICON_192 = loadAsset("icon-192.png", "image/png", "public, max-age=604800, immutable");
const ICON_512 = loadAsset("icon-512.png", "image/png", "public, max-age=604800, immutable");
const ICON_512_MASK = loadAsset("icon-512-maskable.png", "image/png", "public, max-age=604800, immutable");
const ICON_MONO = loadAsset("icon-monochrome.png", "image/png", "public, max-age=604800, immutable");

const ALIGN_MAP = { H: "Hero", A: "Anti-Hero", V: "Villain", N: "Neutral" };
const STAT_KEYS = ["strength", "speed", "durability", "intelligence", "energy", "combat", "hax", "stamina", "power", "versatility"];

function slugify(str) {
  return String(str).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
function escHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function parseIndexData(htmlStr) {
  let characters = [];
  let facts = [];
  const uniCounts = {};
  try {
    const rawMatch = htmlStr.match(/const RAW_DATA\s*=\s*(\[[\s\S]*?\n\s*\]);/);
    if (rawMatch) {
      const rows = new Function(`return ${rawMatch[1]};`)();
      const seen = new Set();
      characters = rows.map((r) => {
        const [name, alias, universe, tier, alignCode, str, spd, dur, intel, eng, cmb, hax, sta, pow, ver, desc] = r;
        const stats = { strength: str, speed: spd, durability: dur, intelligence: intel, energy: eng, combat: cmb, hax, stamina: sta, power: pow, versatility: ver };
        const overall = Number(((str + spd + dur + intel + eng + cmb + hax + sta + pow + ver) / 10).toFixed(1));
        let id = slugify(`${name}-${universe}`);
        if (seen.has(id)) id = `${id}-${seen.size}`;
        seen.add(id);
        uniCounts[universe] = (uniCounts[universe] || 0) + 1;
        return {
          id,
          slug: slugify(name),
          name,
          alias,
          universe,
          tier,
          alignment: ALIGN_MAP[alignCode] || "Neutral",
          overall,
          stats,
          description: desc || ""
        };
      });
    }
    const factsMatch = htmlStr.match(/const CURATED_FACTS\s*=\s*(\[[\s\S]*?\n\s*\]);/);
    if (factsMatch) {
      facts = new Function(`return ${factsMatch[1]};`)();
    }
  } catch (err) {
    console.error("Failed to parse API index:", err.message);
  }
  const byId = new Map(characters.map((c) => [c.id, c]));
  const bySlug = new Map();
  for (const c of characters) {
    if (!bySlug.has(c.slug)) bySlug.set(c.slug, c);
  }
  return { characters, facts, uniCounts, byId, bySlug };
}

const API_DATA = parseIndexData(INDEX_STR);

const TRENDING_PAIRS = [
  ["Superman", "Goku"],
  ["Gojo Satoru", "Saitama"],
  ["Thor", "Kratos"],
  ["Batman", "Iron Man"],
  ["Naruto Uzumaki", "Monkey D. Luffy"],
  ["Darth Vader", "Doctor Doom"],
  ["Omni-Man", "Homelander"],
  ["Wonder Woman", "Captain Marvel"],
  ["Spider-Man", "Deadpool"],
  ["Vegeta", "Ichigo Kurosaki"],
  ["Thanos", "Darkseid"],
  ["Master Chief", "Doom Slayer"]
];

// 32 verified iconic matchups for programmatic SSR /clash/:slugA-vs-:slugB pages & sitemap.xml
const TOP_CLASHES = [
  ["Superman", "Goku"],
  ["Gojo Satoru", "Saitama"],
  ["Thor", "Kratos"],
  ["Batman", "Iron Man"],
  ["Naruto Uzumaki", "Monkey D. Luffy"],
  ["Darth Vader", "Doctor Doom"],
  ["Omni-Man", "Homelander"],
  ["Wonder Woman", "Captain Marvel"],
  ["Spider-Man", "Deadpool"],
  ["Vegeta", "Ichigo Kurosaki"],
  ["Thanos", "Darkseid"],
  ["Master Chief", "Doom Slayer"],
  ["Hulk", "Broly"],
  ["Gandalf", "Albus Dumbledore"],
  ["The Flash (Barry)", "Sonic the Hedgehog"],
  ["Wolverine", "Batman"],
  ["Scarlet Witch", "Doctor Strange"],
  ["Geralt of Rivia", "Aragorn"],
  ["Sephiroth", "Vergil"],
  ["Sauron", "Lord Voldemort"],
  ["Aang", "Korra"],
  ["Black Panther", "Captain America"],
  ["Deadpool", "Wolverine"],
  ["Sasuke Uchiha", "Roronoa Zoro"],
  ["Ryomen Sukuna", "Madara Uchiha"],
  ["Goku", "Saitama"],
  ["Superman", "Thor"],
  ["Joker", "Green Goblin"],
  ["Invincible", "Spider-Man"],
  ["Silver Surfer", "Green Lantern (Hal)"],
  ["Doctor Doom", "Spider-Man"],
  ["Wonder Woman", "Iron Man"]
];

const OPENAPI_SPEC = {
  openapi: "3.1.0",
  info: {
    title: "fictional Public Multiverse API",
    version: BUILD_VERSION,
    description: "Zero-auth, zero-cost, CORS-enabled read-only API for 1,720+ fictional characters across 12 universes, real live Wikimedia/AniList/HN pulse data, daily & weekly growth reports, RSS 2.0 feed, and head-to-head comparisons."
  },
  servers: [{ url: BASE_URL }],
  paths: {
    "/api/v1/health": { get: { summary: "Service health & version", responses: { "200": { description: "Healthy" } } } },
    "/api/v1/meta": { get: { summary: "Index metadata & universe counts", responses: { "200": { description: "Metadata JSON" } } } },
    "/api/v1/characters": {
      get: {
        summary: "Search & filter all 1,720+ characters",
        parameters: [
          { name: "q", in: "query", schema: { type: "string" } },
          { name: "universe", in: "query", schema: { type: "string" } },
          { name: "tier", in: "query", schema: { type: "string" } },
          { name: "align", in: "query", schema: { type: "string" } },
          { name: "sort", in: "query", schema: { type: "string", default: "overall" } },
          { name: "limit", in: "query", schema: { type: "integer", default: 25, maximum: 100 } },
          { name: "offset", in: "query", schema: { type: "integer", default: 0 } }
        ],
        responses: { "200": { description: "Paginated character list" } }
      }
    },
    "/api/v1/characters/{slug}": { get: { summary: "Single character profile", responses: { "200": { description: "Character JSON" }, "404": { description: "Not found" } } } },
    "/api/v1/compare": {
      get: {
        summary: "Head-to-head comparison & win probability",
        parameters: [
          { name: "a", in: "query", required: true, schema: { type: "string" } },
          { name: "b", in: "query", required: true, schema: { type: "string" } }
        ],
        responses: { "200": { description: "Comparison result" } }
      }
    },
    "/api/v1/random": { get: { summary: "Random character profile", responses: { "200": { description: "Character JSON" } } } },
    "/api/v1/trending": { get: { summary: "Daily trending clashes", responses: { "200": { description: "Trending list" } } } },
    "/api/v1/fact/today": { get: { summary: "Today's rotating Fact of the Day", responses: { "200": { description: "Daily fact JSON" } } } },
    "/api/v1/daily": { get: { summary: "Today's complete autonomous daily bundle (matchup, fact, countdown, pulse status)", responses: { "200": { description: "Daily bundle JSON" } } } },
    "/api/v1/pulse": { get: { summary: "Real multi-source live pulse (Wikimedia 7-day pageviews, global top read spikes, AniList top 10, HN Algolia, live auto-facts)", responses: { "200": { description: "Live pulse JSON" } } } },
    "/api/v1/status/report": { get: { summary: "Structured daily growth, expansion & source health report", responses: { "200": { description: "Status & growth report JSON" } } } },
    "/api/v1/github/sources": { get: { summary: "Connected open-source GitHub dataset repositories, licenses & counts", responses: { "200": { description: "GitHub dataset catalog JSON" } } } },
    "/api/v1/enrich/{slug}": { get: { summary: "Verified open-source GitHub character dossier enrichment (comic appearances, debut year, publisher, homeworld, affiliations)", responses: { "200": { description: "Enrichment JSON" }, "404": { description: "Not found" } } } }
  }
};

// Build full programmatic sitemap covering 8 core routes + 30 clash pages + 1,720 character SEO pages = 1,758 URLs!
const TODAY = new Date().toISOString().slice(0, 10);
const SITEMAP_RAW = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  `  <url><loc>${BASE_URL}/</loc><lastmod>${TODAY}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>`,
  ...["directory", "daily", "rankings", "tiers", "simulator", "facts", "bracket"].map(
    (v) => `  <url><loc>${BASE_URL}/#${v}</loc><lastmod>${TODAY}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`
  ),
  ...TOP_CLASHES.map(
    ([a, b]) => `  <url><loc>${BASE_URL}/clash/${slugify(a)}-vs-${slugify(b)}</loc><lastmod>${TODAY}</lastmod><changefreq>weekly</changefreq><priority>0.75</priority></url>`
  ),
  ...API_DATA.characters.map(
    (c) => `  <url><loc>${BASE_URL}/c/${encodeURIComponent(c.id)}</loc><lastmod>${TODAY}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>`
  ),
  "</urlset>"
].join("\n");
const SITEMAP_GZ = zlib.gzipSync(Buffer.from(SITEMAP_RAW), { level: 9 });
const SITEMAP_BUF = Buffer.from(SITEMAP_RAW);
const SITEMAP_URL_COUNT = (SITEMAP_RAW.match(/<url>/g) || []).length;

const ROBOTS_TXT = Buffer.from(`User-agent: *
Allow: /

Sitemap: ${BASE_URL}/sitemap.xml
`);

// Load bundled real-data snapshot immediately so cold starts serve 5/5 live data from ms 0!
const PULSE_FILE = path.join(__dirname, "data", "live-pulse.json");
let pulseCache = {
  version: BUILD_VERSION,
  mode: "seed",
  cost: "$0/month (zero paid API keys)",
  date: TODAY,
  refreshedAt: null,
  nextDailyUtc: new Date(Date.now() + DAILY_MS).toISOString(),
  nextWeeklyDeepUtc: new Date(Date.now() + WEEKLY_MS).toISOString(),
  lastWeeklyDeepAt: null,
  sources: {
    wikimediaPageviews: { status: "pending", count: 0 },
    wikimediaTopSpikes: { status: "pending", count: 0 },
    aniListGraphQL: { status: "pending", count: 0 },
    hnAlgolia: { status: "pending", count: 0 },
    wikipediaFeatured: { status: "pending" }
  },
  liveFacts: [],
  wikiLeaderboard: [],
  wikiSpikes: [],
  aniListTop: [],
  hnStories: [],
  wikiFeatured: null
};
try {
  if (fs.existsSync(PULSE_FILE)) {
    const seeded = JSON.parse(fs.readFileSync(PULSE_FILE, "utf8"));
    pulseCache = { ...pulseCache, ...seeded, loadedFromSnapshot: true };
  }
} catch (err) {
  console.error("Could not load seeded live-pulse.json:", err.message);
}

const GH_ENRICH_FILE = path.join(__dirname, "data", "github-enrichment.json");
let githubEnrichment = { version: BUILD_VERSION, enrichedCount: 0, repos: [], topComicAppearances: [], characters: {} };
try {
  if (fs.existsSync(GH_ENRICH_FILE)) {
    githubEnrichment = JSON.parse(fs.readFileSync(GH_ENRICH_FILE, "utf8"));
  }
} catch (err) {
  console.error("Could not load github-enrichment.json:", err.message);
}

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

function fmtYMD(d) { return d.toISOString().slice(0, 10).replace(/-/g, ""); }
function fmtSlash(d) { return d.toISOString().slice(0, 10).replace(/-/g, "/"); }

async function safeFetchJson(url, opts = {}, timeoutMs = 15000) {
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

let pulseRefreshing = false;
async function refreshAutonomousPulse(mode = "daily-live") {
  if (pulseRefreshing) return;
  pulseRefreshing = true;
  const now = new Date();
  const dateKey = now.toISOString().slice(0, 10);
  const yest = new Date(now.getTime() - DAILY_MS);
  const weekAgo = new Date(now.getTime() - WEEKLY_MS);
  try {
    const pool = mode === "weekly-deep" ? TRACKED_WIKI_CHARS : TRACKED_WIKI_CHARS.slice(0, 12);
    const pvStart = fmtYMD(weekAgo);
    const pvEnd = fmtYMD(yest);
    const pvTask = (async () => {
      const items = [];
      let errors = 0;
      for (let i = 0; i < pool.length; i += 4) {
        const batch = await Promise.all(pool.slice(i, i + 4).map(async (c) => {
          const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(c.article)}/daily/${pvStart}/${pvEnd}`;
          const r = await safeFetchJson(url, {}, 12000);
          if (!r.ok || !Array.isArray(r.data?.items) || !r.data.items.length) { errors++; return null; }
          const rows = r.data.items;
          const totalViews = rows.reduce((s, x) => s + (Number(x.views) || 0), 0);
          const last = rows[rows.length - 1];
          const firstHalf = rows.slice(0, Math.floor(rows.length / 2)).reduce((s, x) => s + (x.views || 0), 0);
          const secondHalf = rows.slice(Math.floor(rows.length / 2)).reduce((s, x) => s + (x.views || 0), 0);
          return {
            name: c.name, universe: c.uni, article: c.article,
            views7d: totalViews,
            latestDaily: last?.views || 0,
            latestDate: last?.timestamp ? `${last.timestamp.slice(0, 4)}-${last.timestamp.slice(4, 6)}-${last.timestamp.slice(6, 8)}` : null,
            trendPct: firstHalf > 0 ? Math.round(((secondHalf - firstHalf) / firstHalf) * 100) : 0,
            wikiUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(c.article)}`
          };
        }));
        for (const x of batch) if (x) items.push(x);
      }
      items.sort((a, b) => b.views7d - a.views7d);
      return { items, errors, status: items.length ? "live" : "fallback" };
    })();

    const spikesTask = safeFetchJson(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${fmtSlash(yest)}`, {}, 15000).then((r) => {
      if (!r.ok || !Array.isArray(r.data?.items?.[0]?.articles)) return { spikes: [], status: "fallback", error: r.error || "empty" };
      const spikes = [];
      for (const a of r.data.items[0].articles) {
        const lower = String(a.article || "").toLowerCase();
        if (lower.startsWith("special:") || lower.startsWith("wikipedia:") || lower === "main_page") continue;
        const ok = POP_CULTURE_KEYWORDS.some((kw) => kw === "thor" ? /(^|[_(\-])thor([_)\-]|$)/.test(lower) : lower.includes(kw));
        if (ok) {
          spikes.push({ title: a.article.replace(/_/g, " "), article: a.article, views: a.views, wikiRank: a.rank, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(a.article)}` });
          if (spikes.length >= 8) break;
        }
      }
      return { spikes, status: spikes.length ? "live" : "fallback", error: null };
    });

    const aniTask = safeFetchJson("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: `{ Page(page:1, perPage:10) { characters(sort:FAVOURITES_DESC) { name { full } favourites siteUrl media(sort:POPULARITY_DESC, perPage:1) { nodes { title { english romaji } } } } } }` })
    }, 15000).then((r) => {
      const chars = r.data?.data?.Page?.characters;
      if (!r.ok || !Array.isArray(chars) || !chars.length) return { items: [], status: "fallback", error: r.error || "empty" };
      return {
        status: "live", error: null,
        items: chars.map((c) => ({
          name: c.name?.full || "Unknown",
          favorites: c.favourites || 0,
          series: c.media?.nodes?.[0]?.title?.english || c.media?.nodes?.[0]?.title?.romaji || "Anime & Manga",
          url: c.siteUrl || null
        }))
      };
    });

    const hnTask = Promise.all([
      safeFetchJson("https://hn.algolia.com/api/v1/search?query=superhero&tags=story&hitsPerPage=8", {}, 15000),
      safeFetchJson("https://hn.algolia.com/api/v1/search?query=anime&tags=story&hitsPerPage=8", {}, 15000)
    ]).then(([r1, r2]) => {
      const seen = new Set();
      const stories = [];
      for (const h of [...(r1.data?.hits || []), ...(r2.data?.hits || [])]) {
        if (!h.title || !h.objectID || seen.has(h.objectID) || /anime\.?js|superhero\.?js/i.test(h.title)) continue;
        seen.add(h.objectID);
        stories.push({ title: h.title, url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`, points: h.points || 0, createdAt: h.created_at || null, source: "Hacker News Algolia" });
      }
      stories.sort((a, b) => b.points - a.points);
      return { stories: stories.slice(0, 6), status: stories.length ? "live" : "fallback", error: stories.length ? null : (r1.error || r2.error || "empty") };
    });

    const featTask = safeFetchJson(`https://en.wikipedia.org/api/rest_v1/feed/featured/${fmtSlash(now)}`, {}, 15000).then((r) => {
      const tfa = r.data?.tfa;
      if (!r.ok || !tfa) return { item: null, status: "fallback", error: r.error || "empty" };
      return { status: "live", error: null, item: { title: tfa.titles?.normalized || tfa.title, extract: String(tfa.extract || "").slice(0, 280), url: tfa.content_urls?.desktop?.page || null } };
    });

    const [pv, sp, an, hn, ft] = await Promise.all([pvTask, spikesTask, aniTask, hnTask, featTask]);
    // Merge refreshed wiki pageviews into existing leaderboard so partial fetches never shrink the table
    const pvMap = new Map((pulseCache.wikiLeaderboard || []).map((c) => [c.name, c]));
    for (const item of pv.items) pvMap.set(item.name, item);
    const wikiLeaderboard = [...pvMap.values()].sort((a, b) => b.views7d - a.views7d);
    const wikiSpikes = sp.spikes.length ? sp.spikes : pulseCache.wikiSpikes;
    const aniListTop = an.items.length ? an.items : pulseCache.aniListTop;
    const hnStories = hn.stories.length ? hn.stories : pulseCache.hnStories;
    const wikiFeatured = ft.item || pulseCache.wikiFeatured;

    const liveFacts = [];
    if (wikiLeaderboard[0]) {
      const top = wikiLeaderboard[0];
      liveFacts.push({ source: "Wikimedia Pageviews (Live)", tag: "Popularity", text: `${top.name} (${top.universe}) leads tracked Wikipedia interest with ${top.views7d.toLocaleString("en-US")} reads over the last 7 days (${top.latestDaily.toLocaleString("en-US")} on ${top.latestDate || dateKey}).` });
    }
    if (wikiSpikes[0]) {
      const s = wikiSpikes[0];
      liveFacts.push({ source: "Wikipedia Global Top Read", tag: "Viral Spike", text: `${s.title} surged to #${s.wikiRank} across ALL of English Wikipedia with ${s.views.toLocaleString("en-US")} reads in a single day.` });
    }
    if (aniListTop[0]) {
      const a = aniListTop[0];
      liveFacts.push({ source: "AniList GraphQL (Live)", tag: "Anime", text: `${a.name} (${a.series}) holds #1 among live AniList community favorites with ${a.favorites.toLocaleString("en-US")} votes.` });
    }
    const riser = [...wikiLeaderboard].sort((x, y) => y.trendPct - x.trendPct)[0];
    if (riser && riser.trendPct > 0) {
      liveFacts.push({ source: "Wikimedia 7-Day Momentum", tag: "Rising Fast", text: `${riser.name} is climbing fastest among tracked icons (+${riser.trendPct}% Wikipedia reader momentum this week).` });
    }

    const nextDaily = new Date(`${dateKey}T00:00:00Z`).getTime() + DAILY_MS;
    const daysToSun = (7 - now.getUTCDay()) || 7;
    const nextWeekly = new Date(`${dateKey}T04:00:00Z`).getTime() + daysToSun * DAILY_MS;

    const anyLive = [pv.status, sp.status, an.status, hn.status, ft.status].includes("live");
    pulseCache = {
      version: BUILD_VERSION,
      mode: anyLive ? mode : `${mode} (preserving snapshot)`,
      cost: "$0/month (zero paid API keys)",
      date: anyLive ? dateKey : pulseCache.date,
      refreshedAt: now.toISOString(),
      nextDailyUtc: new Date(nextDaily).toISOString(),
      nextWeeklyDeepUtc: new Date(nextWeekly).toISOString(),
      lastWeeklyDeepAt: (mode === "weekly-deep" && anyLive) ? now.toISOString() : pulseCache.lastWeeklyDeepAt,
      loadedFromSnapshot: !anyLive,
      sources: {
        wikimediaPageviews: { status: pv.status, count: wikiLeaderboard.length, errors: pv.errors },
        wikimediaTopSpikes: { status: sp.status, count: wikiSpikes.length, error: sp.error },
        aniListGraphQL: { status: an.status, count: aniListTop.length, error: an.error },
        hnAlgolia: { status: hn.status, count: hnStories.length, error: hn.error },
        wikipediaFeatured: { status: ft.status, error: ft.error }
      },
      coordinatedWith: pulseCache.coordinatedWith || "OpenCode (opencode/deepseek-v4.1-flash-free)",
      dailyHighlight: pulseCache.dailyHighlight || null,
      githubDatasets: pulseCache.githubDatasets || null,
      liveFacts: liveFacts.length ? liveFacts : pulseCache.liveFacts,
      wikiLeaderboard: wikiLeaderboard.slice(0, 20),
      wikiSpikes: wikiSpikes.slice(0, 8),
      aniListTop: aniListTop.slice(0, 10),
      hnStories: hnStories.slice(0, 6),
      wikiFeatured
    };
  } catch (err) {
    console.error("Pulse refresh error:", err.message);
  } finally {
    pulseRefreshing = false;
  }
}

function quickProb(a, b) {
  const sa = a.overall * 0.65 + (a.stats.hax * 0.14 + a.stats.speed * 0.11 + a.stats.combat * 0.10);
  const sb = b.overall * 0.65 + (b.stats.hax * 0.14 + b.stats.speed * 0.11 + b.stats.combat * 0.10);
  const pctA = Math.min(96, Math.max(4, Math.round(50 + (sa - sb) * 3.1)));
  return { pctA, pctB: 100 - pctA };
}

function getDailyBundle() {
  const now = new Date();
  const todayKey = now.toISOString().slice(0, 10);
  const midnight = new Date(`${todayKey}T00:00:00Z`).getTime();
  const dayEpoch = Math.floor(midnight / DAILY_MS);
  const totalFacts = Math.max(1, API_DATA.facts.length);
  const factIdx = ((dayEpoch % totalFacts) + totalFacts) % totalFacts;
  const pair = TRENDING_PAIRS[((dayEpoch % TRENDING_PAIRS.length) + TRENDING_PAIRS.length) % TRENDING_PAIRS.length];
  const a = API_DATA.bySlug.get(slugify(pair[0]));
  const b = API_DATA.bySlug.get(slugify(pair[1]));
  const nextUtc = new Date(midnight + DAILY_MS).toISOString();
  const matchup = a && b ? {
    slug: `${a.slug}-vs-${b.slug}`,
    url: `${BASE_URL}/clash/${a.slug}-vs-${b.slug}`,
    shareImageUrl: `${BASE_URL}/share/${a.slug}-vs-${b.slug}.svg`,
    a: { id: a.id, name: a.name, universe: a.universe, tier: a.tier, overall: a.overall },
    b: { id: b.id, name: b.name, universe: b.universe, tier: b.tier, overall: b.overall },
    projectedWinPct: (() => { const p = quickProb(a, b); return { [a.name]: p.pctA, [b.name]: p.pctB }; })()
  } : null;

  return {
    version: BUILD_VERSION,
    date: todayKey,
    nextRotationUtc: nextUtc,
    autonomousCost: "$0/month",
    coordinatedWith: pulseCache.coordinatedWith || "OpenCode (opencode/deepseek-v4.1-flash-free)",
    dailyHighlight: pulseCache.dailyHighlight || null,
    matchupOfTheDay: matchup,
    factOfTheDay: { index: factIdx + 1, total: totalFacts, fact: API_DATA.facts[factIdx] || null },
    pulseStatus: {
      refreshedAt: pulseCache.refreshedAt,
      loadedFromSnapshot: Boolean(pulseCache.loadedFromSnapshot),
      sources: pulseCache.sources,
      liveFactsCount: pulseCache.liveFacts.length,
      wikiLeadersCount: pulseCache.wikiLeaderboard.length,
      spikesCount: pulseCache.wikiSpikes.length,
      aniListCount: pulseCache.aniListTop.length,
      hnCount: pulseCache.hnStories.length
    }
  };
}

function getStatusReport() {
  const daily = getDailyBundle();
  const srcList = Object.entries(pulseCache.sources || {});
  const liveCount = srcList.filter(([, v]) => (v && (v.status === "live" || v === "live"))).length;
  return {
    service: "fictional",
    url: BASE_URL,
    version: BUILD_VERSION,
    build: BUILD_ID,
    cost: "$0/month (Starter Tier)",
    date: daily.date,
    coordinatedWith: daily.coordinatedWith,
    uptimeSeconds: Math.floor((Date.now() - STARTED_AT) / 1000),
    catalog: {
      characters: API_DATA.characters.length,
      universes: Object.keys(API_DATA.uniCounts).length,
      curatedFacts: API_DATA.facts.length,
      liveAutoFacts: pulseCache.liveFacts.length,
      seoCharacterPages: API_DATA.characters.length,
      seoClashPages: TOP_CLASHES.length,
      sitemapUrls: SITEMAP_URL_COUNT
    },
    automation: {
      dailyRotation: "Active (UTC midnight)",
      weeklyDeepSchedule: "Sundays 04:00 UTC (GitHub Actions workflow + in-process timer)",
      lastPulseRefresh: pulseCache.refreshedAt,
      lastWeeklyDeepAt: pulseCache.lastWeeklyDeepAt,
      liveSourcesOnline: `${liveCount}/${srcList.length}`,
      sources: pulseCache.sources,
      rssFeed: `${BASE_URL}/feed.xml`
    },
    dailyHighlight: pulseCache.dailyHighlight || null,
    githubDatasets: {
      enrichedCharacters: githubEnrichment.enrichedCount || 0,
      reposVerified: `${(githubEnrichment.repos || []).filter((r) => r.status === "verified").length}/${(githubEnrichment.repos || []).length}`,
      repos: (githubEnrichment.repos || []).map((r) => ({ repo: r.repo, license: r.license, status: r.status, totalRecords: r.totalRecords || null, matchedCharacters: r.matchedCharacters || null, latestRelease: r.latestRelease || null }))
    },
    highlights: {
      matchupOfTheDay: daily.matchupOfTheDay?.slug || null,
      shareCardSvg: daily.matchupOfTheDay?.shareImageUrl || null,
      wikiLeader7d: pulseCache.wikiLeaderboard[0] ? `${pulseCache.wikiLeaderboard[0].name} (${pulseCache.wikiLeaderboard[0].views7d.toLocaleString("en-US")} reads)` : null,
      topViralSpike: pulseCache.wikiSpikes[0] ? `${pulseCache.wikiSpikes[0].title} (#${pulseCache.wikiSpikes[0].wikiRank} Wikipedia)` : null,
      aniListLeader: pulseCache.aniListTop[0] ? `${pulseCache.aniListTop[0].name} (${pulseCache.aniListTop[0].favorites.toLocaleString("en-US")} favorites)` : null
    }
  };
}

function buildRssXml() {
  const daily = getDailyBundle();
  const rfcDate = new Date().toUTCString();
  const items = [];
  if (pulseCache.dailyHighlight?.headline) {
    items.push({
      title: `Daily Highlight (${pulseCache.date}): ${pulseCache.dailyHighlight.headline}`,
      link: `${BASE_URL}/#livePulseWrap`,
      guid: `fictional-highlight-${pulseCache.date}`,
      desc: pulseCache.dailyHighlight.body || pulseCache.dailyHighlight.headline,
      enclosure: daily.matchupOfTheDay?.shareImageUrl || null
    });
  }
  if (daily.matchupOfTheDay) {
    const m = daily.matchupOfTheDay;
    items.push({
      title: `Matchup of the Day (${daily.date}): ${m.a.name} vs ${m.b.name}`,
      link: `${m.url}?utm_source=rss&utm_medium=feed&utm_campaign=daily_${daily.date}`,
      guid: `fictional-matchup-${daily.date}-${m.slug}`,
      desc: `${m.a.name} (${m.a.universe}, ${m.a.overall}/100) vs ${m.b.name} (${m.b.universe}, ${m.b.overall}/100). Projected win probability: ${m.a.name} ${m.projectedWinPct[m.a.name]}% / ${m.b.name} ${m.projectedWinPct[m.b.name]}%.`,
      enclosure: m.shareImageUrl
    });
  }
  if (daily.factOfTheDay?.fact) {
    const f = daily.factOfTheDay.fact;
    items.push({
      title: `Daily Fact #${daily.factOfTheDay.index}: ${f.title || f.cat || "Multiverse Lore"}`,
      link: `${BASE_URL}/#facts`,
      guid: `fictional-fact-${daily.date}-${daily.factOfTheDay.index}`,
      desc: f.text || f.fact || String(f)
    });
  }
  for (let i = 0; i < pulseCache.liveFacts.length; i++) {
    const lf = pulseCache.liveFacts[i];
    items.push({
      title: `[LIVE ${lf.tag}] ${lf.source}`,
      link: `${BASE_URL}/#livePulseWrap`,
      guid: `fictional-live-${pulseCache.date}-${i}`,
      desc: lf.text
    });
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>fictional — Daily Matchups, Facts &amp; Live Multiverse Pulse</title>',
    `    <link>${BASE_URL}/</link>`,
    `    <atom:link href="${BASE_URL}/feed.xml" rel="self" type="application/rss+xml" />`,
    '    <description>Daily fictional character battles, OpenCode-coordinated highlights, curated multiverse facts, and live Wikimedia/AniList/HN trends from fictional.cloud.run.</description>',
    `    <lastBuildDate>${rfcDate}</lastBuildDate>`,
    ...items.map((it) => `    <item><title>${escHtml(it.title)}</title><link>${escHtml(it.link)}</link><guid isPermaLink="false">${escHtml(it.guid)}</guid><pubDate>${rfcDate}</pubDate><description>${escHtml(it.desc)}</description>${it.enclosure ? `<enclosure url="${escHtml(it.enclosure)}" type="image/svg+xml" length="0" />` : ""}</item>`),
    '  </channel>',
    '</rss>'
  ].join("\n");
}

// Sliding-window rate limiter per IP for public /api/v1/ (120 req/min)
const rateBuckets = new Map();
function checkRate(ip) {
  const now = Date.now();
  const win = 60000;
  let b = rateBuckets.get(ip);
  if (!b || now - b.start > win) {
    b = { start: now, count: 0 };
    rateBuckets.set(ip, b);
    if (rateBuckets.size > 5000) {
      for (const [k, v] of rateBuckets) if (now - v.start > win) rateBuckets.delete(k);
    }
  }
  b.count++;
  return b.count <= 120;
}

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' blob:",
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://upload.wikimedia.org https://thumb.wikimedia.org https://en.wikipedia.org",
    "connect-src 'self' https://en.wikipedia.org https://upload.wikimedia.org",
    "font-src 'self' data:",
    "manifest-src 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'"
  ].join("; ")
};

const STATIC_ROUTES = {
  "/sw.js": [SW_JS, { "Service-Worker-Allowed": "/" }],
  "/manifest.webmanifest": [MANIFEST, {}],
  "/og-image.jpg": [OG_IMAGE, {}],
  "/hero-art.jpg": [HERO_ART_JPG, {}],
  "/hero-art.webp": [HERO_ART_WEBP, {}],
  "/hero-art-sm.webp": [HERO_ART_SM_WEBP, {}],
  "/hero-art.avif": [HERO_ART_AVIF, {}],
  "/hero-art-sm.avif": [HERO_ART_SM_AVIF, {}],
  "/icon-192.png": [ICON_192, {}],
  "/icon-512.png": [ICON_512, {}],
  "/icon-512-maskable.png": [ICON_512_MASK, {}],
  "/icon-monochrome.png": [ICON_MONO, {}]
};

function sendJson(res, status, obj, cacheControl = "public, max-age=300") {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": cacheControl,
    "Access-Control-Allow-Origin": "*",
    "X-App-Version": BUILD_VERSION,
    ...SECURITY_HEADERS
  });
  res.end(JSON.stringify(obj));
}

function sendAsset(req, res, asset, extraHeaders = {}) {
  const ifNoneMatch = String(req.headers["if-none-match"] || "");
  const headers = {
    "Content-Type": asset.contentType,
    "Cache-Control": asset.cacheControl,
    "ETag": asset.etag,
    "X-App-Version": BUILD_VERSION,
    ...SECURITY_HEADERS,
    ...extraHeaders
  };
  if (ifNoneMatch === asset.etag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  if (asset.br || asset.gz) {
    headers["Vary"] = "Accept-Encoding";
    const acceptEnc = String(req.headers["accept-encoding"] || "");
    if (asset.br && acceptEnc.includes("br")) {
      headers["Content-Encoding"] = "br";
      res.writeHead(200, headers);
      res.end(req.method === "HEAD" ? undefined : asset.br);
      return;
    }
    if (asset.gz && acceptEnc.includes("gzip")) {
      headers["Content-Encoding"] = "gzip";
      res.writeHead(200, headers);
      res.end(req.method === "HEAD" ? undefined : asset.gz);
      return;
    }
  }
  res.writeHead(200, headers);
  res.end(req.method === "HEAD" ? undefined : asset.buf);
}

function sendHtmlSsr(req, res, out) {
  const buf = Buffer.from(out, "utf8");
  const acceptEnc = String(req.headers["accept-encoding"] || "");
  const headers = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
    "X-App-Version": BUILD_VERSION,
    "Vary": "Accept-Encoding",
    ...SECURITY_HEADERS
  };
  if (acceptEnc.includes("br")) {
    headers["Content-Encoding"] = "br";
    res.writeHead(200, headers);
    res.end(req.method === "HEAD" ? undefined : zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } }));
  } else if (acceptEnc.includes("gzip")) {
    headers["Content-Encoding"] = "gzip";
    res.writeHead(200, headers);
    res.end(req.method === "HEAD" ? undefined : zlib.gzipSync(buf));
  } else {
    res.writeHead(200, headers);
    res.end(req.method === "HEAD" ? undefined : buf);
  }
}

function renderCharacterSeoPage(req, res, c) {
  const pageTitle = `${escHtml(c.name)} (${escHtml(c.universe)}) — Stats, Origin, Lifeline & Matchups | fictional`;
  const pageDesc = `${escHtml(c.name)} (${escHtml(c.alias)}) — ${escHtml(c.tier)}-tier ${escHtml(c.alignment)} from ${escHtml(c.universe)}. Overall ${c.overall}/100: STR ${c.stats.strength}, SPD ${c.stats.speed}, DUR ${c.stats.durability}, INT ${c.stats.intelligence}, HAX ${c.stats.hax}. Compare vs 1,720+ icons on fictional.`;
  const pageUrl = `${BASE_URL}/c/${encodeURIComponent(c.id)}`;
  const ldChar = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Person",
    name: c.name,
    alternateName: c.alias,
    description: c.description || pageDesc,
    url: pageUrl,
    affiliation: { "@type": "Organization", name: c.universe }
  });
  const out = INDEX_STR
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${pageTitle}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/>/, `<meta name="description" content="${pageDesc}" />`)
    .replace(/<link rel="canonical" href="[^"]*"\s*\/>/, `<link rel="canonical" href="${pageUrl}" />`)
    .replace(/<meta property="og:title" content="[^"]*"\s*\/>/, `<meta property="og:title" content="${pageTitle}" />`)
    .replace(/<meta property="og:description" content="[^"]*"\s*\/>/, `<meta property="og:description" content="${pageDesc}" />`)
    .replace(/<meta property="og:url" content="[^"]*"\s*\/>/, `<meta property="og:url" content="${pageUrl}" />`)
    .replace("</head>", `<script type="application/ld+json">${ldChar}</script><script>window.__INITIAL_CHAR_NAME__=${JSON.stringify(c.name)};</script></head>`);
  sendHtmlSsr(req, res, out);
}

function renderShareCardSvg(req, res, a, b) {
  const { pctA, pctB } = quickProb(a, b);
  const pvMap = new Map((pulseCache.wikiLeaderboard || []).map((x) => [slugify(x.name), x]));
  const pvA = pvMap.get(a.slug);
  const pvB = pvMap.get(b.slug);
  const barW = 920;
  const fillA = Math.round((pctA / 100) * barW);
  const metaA = pvA ? `${pvA.views7d.toLocaleString("en-US")} wiki reads (7d)` : `${a.tier} Tier · ${a.alignment}`;
  const metaB = pvB ? `${pvB.views7d.toLocaleString("en-US")} wiki reads (7d)` : `${b.tier} Tier · ${b.alignment}`;
  const leader = pctA === pctB ? "STATISTICAL DEADLOCK" : `${(pctA > pctB ? a.name : b.name).toUpperCase()} LEADS (${Math.max(pctA, pctB)}%)`;
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0c0d0b"/>
      <stop offset="50%" stop-color="#141810"/>
      <stop offset="100%" stop-color="#0b100e"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#a8df43"/>
      <stop offset="100%" stop-color="#c7f36b"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <circle cx="180" cy="120" r="240" fill="#c7f36b" fill-opacity="0.06"/>
  <circle cx="1020" cy="520" r="260" fill="#5ec6ff" fill-opacity="0.06"/>
  <rect x="44" y="44" width="1112" height="542" rx="28" fill="#141612" stroke="#2c3326" stroke-width="2"/>
  <text x="90" y="106" fill="#c7f36b" font-family="system-ui,-apple-system,sans-serif" font-size="22" font-weight="800" letter-spacing="3">✳ FICTIONAL.CLOUD.RUN · LIVE MATCHUP CARD</text>
  <text x="1110" y="106" text-anchor="end" fill="#8a8e81" font-family="system-ui,-apple-system,sans-serif" font-size="20" font-weight="600">${escHtml(pulseCache.date || TODAY)}</text>

  <text x="90" y="218" fill="#f3f4ef" font-family="system-ui,-apple-system,sans-serif" font-size="50" font-weight="800">${escHtml(a.name)}</text>
  <text x="90" y="260" fill="#c7f36b" font-family="system-ui,-apple-system,sans-serif" font-size="24" font-weight="700">${escHtml(a.universe)} · ${a.overall}/100</text>
  <text x="90" y="294" fill="#9ea394" font-family="system-ui,-apple-system,sans-serif" font-size="19">${escHtml(metaA)}</text>

  <text x="600" y="240" text-anchor="middle" fill="#c7f36b" font-family="system-ui,-apple-system,sans-serif" font-size="38" font-weight="900">VS</text>

  <text x="1110" y="218" text-anchor="end" fill="#f3f4ef" font-family="system-ui,-apple-system,sans-serif" font-size="50" font-weight="800">${escHtml(b.name)}</text>
  <text x="1110" y="260" text-anchor="end" fill="#7dd3fc" font-family="system-ui,-apple-system,sans-serif" font-size="24" font-weight="700">${escHtml(b.universe)} · ${b.overall}/100</text>
  <text x="1110" y="294" text-anchor="end" fill="#9ea394" font-family="system-ui,-apple-system,sans-serif" font-size="19">${escHtml(metaB)}</text>

  <text x="140" y="390" fill="#c7f36b" font-family="system-ui,-apple-system,sans-serif" font-size="42" font-weight="900">${pctA}%</text>
  <text x="1060" y="390" text-anchor="end" fill="#7dd3fc" font-family="system-ui,-apple-system,sans-serif" font-size="42" font-weight="900">${pctB}%</text>
  <rect x="140" y="410" width="${barW}" height="30" rx="15" fill="#242921"/>
  <rect x="140" y="410" width="${fillA}" height="30" rx="15" fill="url(#accent)"/>
  <text x="600" y="486" text-anchor="middle" fill="#f3f4ef" font-family="system-ui,-apple-system,sans-serif" font-size="24" font-weight="800" letter-spacing="1.5">${escHtml(leader)}</text>
  <text x="600" y="538" text-anchor="middle" fill="#8a8e81" font-family="system-ui,-apple-system,sans-serif" font-size="20">1,720+ Characters · 10,000-Fight Monte Carlo Arena · Zero Tracking · $0/mo</text>
</svg>`;
  res.writeHead(200, {
    "Content-Type": "image/svg+xml; charset=utf-8",
    "Cache-Control": "public, max-age=1800, stale-while-revalidate=86400",
    "X-App-Version": BUILD_VERSION,
    ...SECURITY_HEADERS
  });
  res.end(req.method === "HEAD" ? undefined : Buffer.from(svg, "utf8"));
}

function renderClashSeoPage(req, res, a, b) {
  const { pctA, pctB } = quickProb(a, b);
  const leader = pctA === pctB ? "statistical deadlock" : `${pctA > pctB ? a.name : b.name} (${Math.max(pctA, pctB)}% projected win rate)`;
  const pageTitle = `${escHtml(a.name)} vs ${escHtml(b.name)} — Who Would Win? Stats & Simulation | fictional`;
  const pageDesc = `${escHtml(a.name)} (${escHtml(a.universe)}, ${a.overall}/100) vs ${escHtml(b.name)} (${escHtml(b.universe)}, ${b.overall}/100). Current edge: ${escHtml(leader)}. Run up to 10,000 Monte Carlo battle simulations live on fictional.`;
  const slugPair = `${encodeURIComponent(a.slug)}-vs-${encodeURIComponent(b.slug)}`;
  const pageUrl = `${BASE_URL}/clash/${slugPair}`;
  const shareImgUrl = `${BASE_URL}/share/${slugPair}.svg`;
  const ldClash = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Article", headline: `${a.name} vs ${b.name} — Multiverse Battle Comparison`, description: pageDesc, url: pageUrl, image: shareImgUrl, dateModified: pulseCache.date || TODAY, publisher: { "@type": "Organization", name: "fictional", url: BASE_URL } },
      { "@type": "FAQPage", mainEntity: [{ "@type": "Question", name: `Who wins between ${a.name} and ${b.name}?`, acceptedAnswer: { "@type": "Answer", text: `Based on fictional's 10-attribute index (${a.name} ${a.overall}/100 vs ${b.name} ${b.overall}/100), the projected edge goes to ${leader}. Launch the Live Canvas Clash Arena to run up to 10,000 Monte Carlo simulations.` } }] }
    ]
  });
  const out = INDEX_STR
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${pageTitle}</title>`)
    .replace(/<meta name="description" content="[^"]*"\s*\/>/, `<meta name="description" content="${pageDesc}" />`)
    .replace(/<link rel="canonical" href="[^"]*"\s*\/>/, `<link rel="canonical" href="${pageUrl}" />`)
    .replace(/<meta property="og:title" content="[^"]*"\s*\/>/, `<meta property="og:title" content="${pageTitle}" />`)
    .replace(/<meta property="og:description" content="[^"]*"\s*\/>/, `<meta property="og:description" content="${pageDesc}" />`)
    .replace(/<meta property="og:url" content="[^"]*"\s*\/>/, `<meta property="og:url" content="${pageUrl}" />`)
    .replace(/<meta property="og:image" content="[^"]*"\s*\/>/, `<meta property="og:image" content="${shareImgUrl}" />`)
    .replace(/<meta name="twitter:image" content="[^"]*"\s*\/>/, `<meta name="twitter:image" content="${shareImgUrl}" />`)
    .replace("</head>", `<script type="application/ld+json">${ldClash}</script><script>window.__INITIAL_CLASH__=${JSON.stringify([a.name, b.name])};</script></head>`);
  sendHtmlSsr(req, res, out);
}

const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url || "/", BASE_URL);
  const urlPath = parsedUrl.pathname;

  if (urlPath === "/healthz" || urlPath === "/api/health" || urlPath === "/api/v1/health") {
    sendJson(res, 200, {
      status: "ok",
      version: BUILD_VERSION,
      build: BUILD_ID,
      characters: API_DATA.characters.length,
      sitemapUrls: SITEMAP_URL_COUNT,
      autonomousCost: "$0/month",
      coordinatedWith: pulseCache.coordinatedWith || "OpenCode (opencode/deepseek-v4.1-flash-free)",
      uptimeSeconds: Math.floor((Date.now() - STARTED_AT) / 1000)
    }, "no-store");
    return;
  }

  if (urlPath === "/feed.xml") {
    const xml = Buffer.from(buildRssXml(), "utf8");
    res.writeHead(200, {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=1800",
      "X-App-Version": BUILD_VERSION,
      ...SECURITY_HEADERS
    });
    res.end(req.method === "HEAD" ? undefined : xml);
    return;
  }

  // Dynamic 1200x630 SVG Share Scorecard: /share/:slugA-vs-:slugB.svg
  if (urlPath.startsWith("/share/") && urlPath.length > 7) {
    const rawPair = decodeURIComponent(urlPath.slice(7)).replace(/\.svg$/i, "").replace(/\/+$/, "").toLowerCase();
    const parts = rawPair.split("-vs-");
    if (parts.length === 2 && parts[0] && parts[1]) {
      const a = API_DATA.byId.get(parts[0]) || API_DATA.bySlug.get(slugify(parts[0]));
      const b = API_DATA.byId.get(parts[1]) || API_DATA.bySlug.get(slugify(parts[1]));
      if (a && b) { renderShareCardSvg(req, res, a, b); return; }
    }
  }

  // SEO alias redirect: /matchup/:slug -> /clash/:slug
  if (urlPath.startsWith("/matchup/") && urlPath.length > 9) {
    const target = `/clash/${encodeURIComponent(decodeURIComponent(urlPath.slice(9)).replace(/\/+$/, ""))}`;
    res.writeHead(301, { Location: target, "Cache-Control": "public, max-age=86400", ...SECURITY_HEADERS });
    res.end();
    return;
  }

  // Programmatic SSR clash routes: /clash/:slugA-vs-:slugB
  if (urlPath.startsWith("/clash/") && urlPath.length > 7) {
    const rawPair = decodeURIComponent(urlPath.slice(7)).replace(/\/+$/, "").toLowerCase();
    const parts = rawPair.split("-vs-");
    if (parts.length === 2 && parts[0] && parts[1]) {
      const a = API_DATA.byId.get(parts[0]) || API_DATA.bySlug.get(slugify(parts[0]));
      const b = API_DATA.byId.get(parts[1]) || API_DATA.bySlug.get(slugify(parts[1]));
      if (a && b) { renderClashSeoPage(req, res, a, b); return; }
    }
  }

  // Programmatic SEO character routes: /c/:slug
  if (urlPath.startsWith("/c/") && urlPath.length > 3) {
    const rawSlug = decodeURIComponent(urlPath.slice(3)).replace(/\/+$/, "").toLowerCase();
    const found = API_DATA.byId.get(rawSlug) || API_DATA.bySlug.get(slugify(rawSlug));
    if (found) { renderCharacterSeoPage(req, res, found); return; }
  }

  // Public read-only REST API v1
  if (urlPath.startsWith("/api/v1/")) {
    const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "anon").split(",")[0].trim();
    if (!checkRate(ip)) {
      sendJson(res, 429, { error: "Rate limit exceeded (120 requests/min)" }, "no-store");
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      sendJson(res, 405, { error: "Method not allowed — API is read-only" }, "no-store");
      return;
    }
    if (urlPath === "/api/v1/openapi.json") { sendJson(res, 200, OPENAPI_SPEC, "public, max-age=3600"); return; }
    if (urlPath === "/api/v1/status/report") { sendJson(res, 200, getStatusReport(), "public, max-age=300"); return; }
    if (urlPath === "/api/v1/daily") { sendJson(res, 200, getDailyBundle(), "public, max-age=900"); return; }
    if (urlPath === "/api/v1/pulse") { sendJson(res, 200, pulseCache, "public, max-age=600"); return; }
    if (urlPath === "/api/v1/github/sources") {
      sendJson(res, 200, {
        version: githubEnrichment.version || BUILD_VERSION,
        refreshedAt: githubEnrichment.refreshedAt || null,
        enrichedCount: githubEnrichment.enrichedCount || 0,
        repos: githubEnrichment.repos || [],
        topComicAppearances: githubEnrichment.topComicAppearances || []
      }, "public, max-age=3600");
      return;
    }
    if (urlPath.startsWith("/api/v1/enrich/")) {
      const rawSlug = decodeURIComponent(urlPath.slice("/api/v1/enrich/".length)).replace(/\/+$/, "").toLowerCase();
      const key = slugify(rawSlug);
      const entry = githubEnrichment.characters?.[key] || githubEnrichment.characters?.[API_DATA.byId.get(rawSlug)?.slug || ""];
      if (!entry) { sendJson(res, 404, { error: "No open-source GitHub enrichment for that character slug" }, "no-store"); return; }
      sendJson(res, 200, { slug: key, ...entry }, "public, max-age=3600");
      return;
    }
    if (urlPath === "/api/v1/meta") {
      sendJson(res, 200, {
        name: "fictional",
        version: BUILD_VERSION,
        build: BUILD_ID,
        url: BASE_URL,
        autonomousCost: "$0/month",
        totalCharacters: API_DATA.characters.length,
        totalUniverses: Object.keys(API_DATA.uniCounts).length,
        totalCuratedFacts: API_DATA.facts.length,
        totalLiveAutoFacts: pulseCache.liveFacts.length,
        totalClashPages: TOP_CLASHES.length,
        sitemapUrls: SITEMAP_URL_COUNT,
        rssFeed: `${BASE_URL}/feed.xml`,
        statKeys: STAT_KEYS,
        universes: API_DATA.uniCounts,
        openapi: `${BASE_URL}/api/v1/openapi.json`,
        endpoints: Object.keys(OPENAPI_SPEC.paths)
      });
      return;
    }
    if (urlPath === "/api/v1/random") {
      sendJson(res, 200, API_DATA.characters[Math.floor(Math.random() * API_DATA.characters.length)], "no-store");
      return;
    }
    if (urlPath === "/api/v1/compare") {
      const qa = (parsedUrl.searchParams.get("a") || "").toLowerCase();
      const qb = (parsedUrl.searchParams.get("b") || "").toLowerCase();
      const a = API_DATA.byId.get(qa) || API_DATA.bySlug.get(slugify(qa));
      const b = API_DATA.byId.get(qb) || API_DATA.bySlug.get(slugify(qb));
      if (!a || !b) { sendJson(res, 404, { error: "Provide valid ?a=<slug>&b=<slug> characters" }, "no-store"); return; }
      const { pctA, pctB } = quickProb(a, b);
      const deltas = {};
      for (const k of STAT_KEYS) deltas[k] = a.stats[k] - b.stats[k];
      sendJson(res, 200, { a, b, projectedWinPct: { [a.name]: pctA, [b.name]: pctB }, leader: pctA === pctB ? "Tie" : (pctA > pctB ? a.name : b.name), statDeltas: deltas });
      return;
    }
    if (urlPath === "/api/v1/fact/today") {
      const todayKey = new Date().toISOString().slice(0, 10);
      const dayEpoch = Math.floor(new Date(todayKey + "T00:00:00Z").getTime() / DAILY_MS);
      const total = Math.max(1, API_DATA.facts.length);
      const idx = ((dayEpoch % total) + total) % total;
      sendJson(res, 200, { date: todayKey, index: idx + 1, total, fact: API_DATA.facts[idx] || null }, "public, max-age=3600");
      return;
    }
    if (urlPath === "/api/v1/trending") {
      const todayKey = new Date().toISOString().slice(0, 10);
      const dayEpoch = Math.floor(new Date(todayKey + "T00:00:00Z").getTime() / DAILY_MS);
      const items = [];
      for (let i = 0; i < 6; i++) {
        const pair = TRENDING_PAIRS[(dayEpoch + i) % TRENDING_PAIRS.length];
        const a = API_DATA.bySlug.get(slugify(pair[0]));
        const b = API_DATA.bySlug.get(slugify(pair[1]));
        if (a && b) items.push({ a: { id: a.id, name: a.name, universe: a.universe, overall: a.overall }, b: { id: b.id, name: b.name, universe: b.universe, overall: b.overall } });
      }
      sendJson(res, 200, { date: todayKey, trending: items }, "public, max-age=1800");
      return;
    }
    if (urlPath === "/api/v1/characters") {
      const q = (parsedUrl.searchParams.get("q") || "").trim().toLowerCase();
      const uni = (parsedUrl.searchParams.get("universe") || "").trim().toLowerCase();
      const tier = (parsedUrl.searchParams.get("tier") || "").trim().toLowerCase();
      const align = (parsedUrl.searchParams.get("align") || "").trim().toLowerCase();
      const sort = (parsedUrl.searchParams.get("sort") || "overall").trim().toLowerCase();
      const limit = Math.min(100, Math.max(1, Number(parsedUrl.searchParams.get("limit")) || 25));
      const offset = Math.max(0, Number(parsedUrl.searchParams.get("offset")) || 0);
      let list = API_DATA.characters;
      if (uni) list = list.filter((c) => c.universe.toLowerCase() === uni);
      if (tier) list = list.filter((c) => c.tier.toLowerCase() === tier);
      if (align) list = list.filter((c) => c.alignment.toLowerCase() === align);
      if (q) list = list.filter((c) => c.name.toLowerCase().includes(q) || c.alias.toLowerCase().includes(q) || c.universe.toLowerCase().includes(q));
      if (sort === "name") list = [...list].sort((a, b) => a.name.localeCompare(b.name));
      else if (STAT_KEYS.includes(sort)) list = [...list].sort((a, b) => b.stats[sort] - a.stats[sort]);
      else list = [...list].sort((a, b) => b.overall - a.overall);
      sendJson(res, 200, { total: list.length, offset, limit, results: list.slice(offset, offset + limit) });
      return;
    }
    if (urlPath.startsWith("/api/v1/characters/")) {
      const slug = decodeURIComponent(urlPath.slice("/api/v1/characters/".length)).toLowerCase();
      const found = API_DATA.byId.get(slug) || API_DATA.bySlug.get(slugify(slug));
      if (!found) { sendJson(res, 404, { error: "Character not found" }, "no-store"); return; }
      const enrichment = githubEnrichment.characters?.[found.slug] || null;
      sendJson(res, 200, enrichment ? { ...found, enrichment } : found);
      return;
    }
    sendJson(res, 404, { error: "API endpoint not found" }, "no-store");
    return;
  }

  if (urlPath === "/favicon.ico") { res.writeHead(204); res.end(); return; }

  if (urlPath === "/robots.txt") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600", ...SECURITY_HEADERS });
    res.end(ROBOTS_TXT);
    return;
  }

  if (urlPath === "/sitemap.xml") {
    const acceptEnc = String(req.headers["accept-encoding"] || "");
    const headers = { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600", "Vary": "Accept-Encoding", ...SECURITY_HEADERS };
    if (acceptEnc.includes("gzip")) {
      headers["Content-Encoding"] = "gzip";
      res.writeHead(200, headers);
      res.end(req.method === "HEAD" ? undefined : SITEMAP_GZ);
    } else {
      res.writeHead(200, headers);
      res.end(req.method === "HEAD" ? undefined : SITEMAP_BUF);
    }
    return;
  }

  if (Object.prototype.hasOwnProperty.call(STATIC_ROUTES, urlPath)) {
    const [asset, extra] = STATIC_ROUTES[urlPath];
    sendAsset(req, res, asset, extra);
    return;
  }

  if (urlPath === "/" || urlPath === "/index.html" || !path.extname(urlPath)) {
    sendAsset(req, res, INDEX);
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", ...SECURITY_HEADERS });
  res.end("Not Found");
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`fictional v${BUILD_VERSION} (${BUILD_ID}) listening on port ${PORT} (chars=${API_DATA.characters.length}, clashes=${TOP_CLASHES.length}, sitemap=${SITEMAP_URL_COUNT} URLs, seededPulse=${Boolean(pulseCache.wikiLeaderboard.length)})`);
  // Non-blocking autonomous live refresh (Daily + Weekly deep)
  refreshAutonomousPulse("daily-live").catch(() => {});
  setInterval(() => { refreshAutonomousPulse("daily-live").catch(() => {}); }, DAILY_MS).unref();
  setInterval(() => { refreshAutonomousPulse("weekly-deep").catch(() => {}); }, WEEKLY_MS).unref();
});

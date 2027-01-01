import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const DATA_DIR = path.join(ROOT, "data");
const OUT_FILE = path.join(DATA_DIR, "github-enrichment.json");
const PULSE_FILE = path.join(DATA_DIR, "live-pulse.json");
const UA = "fictional-github-sync/4.4 (+https://fictional.cloud.run)";

function slugify(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

async function fetchText(url, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": UA } });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}`, text: null };
    return { ok: true, error: null, text: await res.text() };
  } catch (err) {
    return { ok: false, error: err?.name === "AbortError" ? "timeout" : String(err?.cause?.code || err?.message || "err"), text: null };
  } finally {
    clearTimeout(timer);
  }
}

function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === "," && !inQ) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function cleanComicName(raw) {
  return String(raw || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
}

function loadIndexSlugs() {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const m = html.match(/const RAW_DATA\s*=\s*(\[[\s\S]*?\n\s*\]);/);
  if (!m) return new Set();
  const rows = new Function(`return ${m[1]};`)();
  const s = new Set();
  for (const r of rows) s.add(slugify(r[0]));
  return s;
}

async function main() {
  const indexSlugs = loadIndexSlugs();
  const now = new Date();
  const dateKey = now.toISOString().slice(0, 10);

  const [heroRes, swRes, marvelRes, dcRes, animeRelRes] = await Promise.all([
    fetchText("https://raw.githubusercontent.com/akabab/superhero-api/master/api/all.json"),
    fetchText("https://raw.githubusercontent.com/akabab/starwars-api/0.2.1/api/all.json"),
    fetchText("https://raw.githubusercontent.com/fivethirtyeight/data/master/comic-characters/marvel-wikia-data.csv"),
    fetchText("https://raw.githubusercontent.com/fivethirtyeight/data/master/comic-characters/dc-wikia-data.csv"),
    fetchText("https://api.github.com/repos/manami-project/anime-offline-database/releases/latest")
  ]);

  const bySlug = {};
  const repos = [];
  const topAppearances = [];

  // 1. akabab/superhero-api (MIT)
  let heroMatched = 0;
  let heroTotal = 0;
  if (heroRes.ok && heroRes.text) {
    try {
      const heroes = JSON.parse(heroRes.text);
      heroTotal = heroes.length;
      for (const h of heroes) {
        const key = slugify(h.name);
        if (!indexSlugs.has(key)) continue;
        bySlug[key] = {
          ...(bySlug[key] || {}),
          name: h.name,
          fullName: h.biography?.fullName || null,
          publisher: h.biography?.publisher || null,
          firstAppearance: h.biography?.firstAppearance && h.biography.firstAppearance !== "-" ? h.biography.firstAppearance : null,
          placeOfBirth: h.biography?.placeOfBirth && h.biography.placeOfBirth !== "-" ? h.biography.placeOfBirth : null,
          height: h.appearance?.height?.[1] || h.appearance?.height?.[0] || null,
          weight: h.appearance?.weight?.[1] || h.appearance?.weight?.[0] || null,
          occupation: h.work?.occupation && h.work.occupation !== "-" ? String(h.work.occupation).slice(0, 140) : null,
          groupAffiliation: h.connections?.groupAffiliation && h.connections.groupAffiliation !== "-" ? String(h.connections.groupAffiliation).slice(0, 180) : null,
          sources: Array.from(new Set([...(bySlug[key]?.sources || []), "akabab/superhero-api"]))
        };
        heroMatched++;
      }
    } catch {}
  }
  repos.push({
    repo: "akabab/superhero-api",
    url: "https://github.com/akabab/superhero-api",
    license: "MIT",
    status: heroTotal > 0 ? "verified" : "fallback",
    totalRecords: heroTotal,
    matchedCharacters: heroMatched,
    provides: "Full names, publishers, first appearances, heights/weights, occupations, team affiliations"
  });

  // 2. akabab/starwars-api
  let swMatched = 0;
  let swTotal = 0;
  if (swRes.ok && swRes.text) {
    try {
      const swChars = JSON.parse(swRes.text);
      swTotal = swChars.length;
      for (const s of swChars) {
        const key = slugify(s.name);
        if (!indexSlugs.has(key)) continue;
        bySlug[key] = {
          ...(bySlug[key] || {}),
          name: s.name,
          homeworld: Array.isArray(s.homeworld) ? s.homeworld[0] : (s.homeworld || null),
          species: s.species || null,
          affiliations: Array.isArray(s.affiliations) ? s.affiliations.slice(0, 5) : [],
          sources: Array.from(new Set([...(bySlug[key]?.sources || []), "akabab/starwars-api"]))
        };
        swMatched++;
      }
    } catch {}
  }
  repos.push({
    repo: "akabab/starwars-api",
    url: "https://github.com/akabab/starwars-api",
    license: "MIT",
    status: swTotal > 0 ? "verified" : "fallback",
    totalRecords: swTotal,
    matchedCharacters: swMatched,
    provides: "Star Wars homeworlds, species, and faction affiliations"
  });

  // 3. fivethirtyeight/data (comic-characters CSV: Marvel + DC appearances)
  let comicTotal = 0;
  let comicMatched = 0;
  const parseComicCsv = (csvText, pubLabel) => {
    const lines = csvText.split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) return;
    comicTotal += lines.length - 1;
    const header = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
    const iName = header.indexOf("name");
    const iApp = header.indexOf("appearances");
    const iFirst = header.indexOf("first appearance");
    const iYear = header.indexOf("year");
    const iAlive = header.indexOf("alive");
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      const apps = Number(cols[iApp]) || 0;
      if (apps < 25) continue;
      const baseName = cleanComicName(cols[iName]);
      const key = slugify(baseName);
      if (!indexSlugs.has(key)) continue;
      const existing = bySlug[key];
      if (!existing || apps > (existing.comicAppearances || 0)) {
        bySlug[key] = {
          ...(existing || {}),
          name: existing?.name || baseName,
          publisher: existing?.publisher || pubLabel,
          comicAppearances: apps,
          firstAppearanceDate: cols[iFirst] || existing?.firstAppearanceDate || null,
          debutYear: Number(cols[iYear]) || existing?.debutYear || null,
          comicStatus: cols[iAlive] || null,
          sources: Array.from(new Set([...(existing?.sources || []), "fivethirtyeight/data"]))
        };
        if (!existing?.comicAppearances) comicMatched++;
        topAppearances.push({ name: baseName, universe: pubLabel === "Marvel Comics" ? "Marvel" : "DC", appearances: apps, debutYear: Number(cols[iYear]) || null });
      }
    }
  };
  if (marvelRes.ok && marvelRes.text) parseComicCsv(marvelRes.text, "Marvel Comics");
  if (dcRes.ok && dcRes.text) parseComicCsv(dcRes.text, "DC Comics");
  topAppearances.sort((a, b) => b.appearances - a.appearances);
  const dedupTop = [];
  const seenTop = new Set();
  for (const t of topAppearances) {
    if (seenTop.has(slugify(t.name))) continue;
    seenTop.add(slugify(t.name));
    dedupTop.push(t);
    if (dedupTop.length >= 12) break;
  }
  repos.push({
    repo: "fivethirtyeight/data",
    url: "https://github.com/fivethirtyeight/data/tree/master/comic-characters",
    license: "CC BY 4.0",
    status: comicTotal > 0 ? "verified" : "fallback",
    totalRecords: comicTotal,
    matchedCharacters: comicMatched,
    provides: "Historical Marvel & DC comic appearance counts and debut years"
  });

  // 4. manami-project/anime-offline-database (metadata release tracker)
  let animeRelease = null;
  if (animeRelRes.ok && animeRelRes.text) {
    try {
      const rel = JSON.parse(animeRelRes.text);
      animeRelease = { tag: rel.tag_name, publishedAt: rel.published_at, url: rel.html_url };
    } catch {}
  }
  repos.push({
    repo: "manami-project/anime-offline-database",
    url: "https://github.com/manami-project/anime-offline-database",
    license: "CC BY-SA 4.0",
    status: animeRelease ? "verified" : "fallback",
    latestRelease: animeRelease?.tag || null,
    publishedAt: animeRelease?.publishedAt || null,
    releaseUrl: animeRelease?.url || null,
    provides: "Cross-referenced MAL/AniList/AniDB/Kitsu anime catalog release tracker"
  });

  const payload = {
    version: "4.4.0",
    date: dateKey,
    refreshedAt: now.toISOString(),
    enrichedCount: Object.keys(bySlug).length,
    repos,
    topComicAppearances: dedupTop,
    characters: bySlug
  };

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2) + "\n", "utf8");

  // Also attach summary into data/live-pulse.json if present
  if (fs.existsSync(PULSE_FILE)) {
    try {
      const pulse = JSON.parse(fs.readFileSync(PULSE_FILE, "utf8"));
      pulse.githubDatasets = {
        refreshedAt: payload.refreshedAt,
        enrichedCount: payload.enrichedCount,
        reposVerified: `${repos.filter((r) => r.status === "verified").length}/${repos.length}`,
        repos,
        topComicAppearances: dedupTop.slice(0, 8)
      };
      fs.writeFileSync(PULSE_FILE, JSON.stringify(pulse, null, 2) + "\n", "utf8");
    } catch {}
  }

  console.log(
    `[sync-github-sources] Saved ${OUT_FILE} | enriched=${payload.enrichedCount} chars | ` +
    `superhero-api=${heroMatched}/${heroTotal}, starwars-api=${swMatched}/${swTotal}, ` +
    `comic-csv=${comicMatched}/${comicTotal}, anime-db=${animeRelease?.tag || "fallback"}`
  );
}

main();

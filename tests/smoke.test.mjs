import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { spawn } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.webmanifest"), "utf8"));

test("manifest includes 192, 512, maskable, and monochrome PNG icons", () => {
  const purposes = new Set(manifest.icons.map((i) => i.purpose));
  const sizes = new Set(manifest.icons.map((i) => i.sizes));
  assert.ok(sizes.has("192x192"));
  assert.ok(sizes.has("512x512"));
  assert.ok(purposes.has("maskable"));
  assert.ok(purposes.has("monochrome"));
  for (const ic of manifest.icons) {
    assert.ok(fs.existsSync(path.join(ROOT, ic.src.replace(/^\//, ""))), `Missing icon ${ic.src}`);
  }
});

test("dataset contains 1,720 unique characters with valid 0-100 stats", () => {
  const m = html.match(/const RAW_DATA\s*=\s*(\[[\s\S]*?\n\s*\]);/);
  assert.ok(m, "RAW_DATA block not found");
  const rows = vm.runInNewContext(m[1]);
  assert.equal(rows.length, 1720);
  const keys = new Set();
  for (const r of rows) {
    const [name, alias, uni, tier, align] = r;
    assert.ok(name && alias && uni && tier && align);
    const k = `${name}|${uni}`.toLowerCase();
    assert.ok(!keys.has(k), `Duplicate character: ${k}`);
    keys.add(k);
    for (let i = 5; i < 15; i++) {
      assert.ok(typeof r[i] === "number" && r[i] >= 0 && r[i] <= 100);
    }
  }
});

test("CURATED_FACTS, live-pulse.json & github-enrichment.json are populated", () => {
  const m = html.match(/const CURATED_FACTS\s*=\s*(\[[\s\S]*?\n\s*\]);/);
  assert.ok(m);
  const facts = vm.runInNewContext(m[1]);
  assert.ok(facts.length >= 60);

  const pulse = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "live-pulse.json"), "utf8"));
  assert.equal(pulse.wikiLeaderboard.length, 20);
  assert.ok(pulse.dailyHighlight?.headline && pulse.dailyHighlight?.body);
  assert.ok(pulse.githubDatasets?.repos?.length === 4);

  const gh = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "github-enrichment.json"), "utf8"));
  assert.ok(gh.enrichedCount >= 350);
  assert.ok(gh.characters["spider-man"]?.comicAppearances >= 4000);
});

test("v4.4 markers, RSS & hreflang exist across index.html and sw.js", () => {
  for (const marker of [
    "batchFetchWikiProfiles",
    "scrollGlowBar",
    "achDialog",
    "langSelect",
    "clashSpeedBtn",
    "livePulseWrap",
    "pulseDailyHighlight",
    "copyDailyCardBtn",
    'data-pulse-tab="github"',
    "challengeFriendBtn",
    "feed.xml",
    "4.4.0",
    "akabab/superhero-api",
    "fivethirtyeight/data",
    'hreflang="en"'
  ]) {
    assert.ok(html.includes(marker), `Missing v4.4 marker: ${marker}`);
  }
  for (const marker of ["fictional-static-v4", "fictional-wiki-sw-v4", "fictional-portraits-v4", "CACHE_PORTRAITS"]) {
    assert.ok(sw.includes(marker), `Missing SW v4 marker: ${marker}`);
  }
});

test("all inline scripts and 5-node JSON-LD parse cleanly without fabricated social URLs", () => {
  const scripts = [...html.matchAll(/<script(?![^>]*src=)([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length >= 2);
  let graphCount = 0;
  for (const [, attrs, code] of scripts) {
    if (attrs.includes("application/ld+json")) {
      const parsed = JSON.parse(code);
      graphCount = parsed["@graph"].length;
      const types = new Set(parsed["@graph"].map((n) => n["@type"]));
      for (const reqType of ["WebSite", "Organization", "WebApplication", "FAQPage", "BreadcrumbList"]) {
        assert.ok(types.has(reqType), `JSON-LD @graph missing ${reqType}`);
      }
      const org = parsed["@graph"].find((n) => n["@type"] === "Organization");
      assert.equal(org.sameAs, undefined);
    } else {
      new vm.Script(code);
    }
  }
  assert.equal(graphCount, 5);
});

test("live server HTTP integration: v4.4.0, GitHub enrichment, SVG scorecard, /matchup/ 301, RSS enclosure & sitemap 1,760", async () => {
  const port = 18944;
  const proc = spawn("node", ["server.js"], { cwd: ROOT, env: { ...process.env, PORT: String(port) }, stdio: "pipe" });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("Server startup timeout")), 5000);
    proc.stdout.once("data", () => { clearTimeout(t); resolve(); });
    proc.once("exit", (c) => { clearTimeout(t); reject(new Error(`Server exited ${c}`)); });
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    const r0 = await fetch(base + "/");
    assert.equal(r0.status, 200);
    assert.equal(r0.headers.get("x-app-version"), "4.4.0");
    const etag = r0.headers.get("etag");
    assert.equal((await fetch(base + "/", { headers: { "If-None-Match": etag } })).status, 304);

    // GitHub Dataset API & Spider-Man enrichment
    const ghSources = await (await fetch(base + "/api/v1/github/sources")).json();
    assert.equal(ghSources.repos.length, 4);
    assert.ok(ghSources.enrichedCount >= 350);

    const spEnrich = await (await fetch(base + "/api/v1/enrich/spider-man")).json();
    assert.equal(spEnrich.comicAppearances, 4043);
    assert.equal(spEnrich.firstAppearance, "Amazing Fantasy #15");

    const spChar = await (await fetch(base + "/api/v1/characters/spider-man")).json();
    assert.ok(spChar.enrichment && spChar.enrichment.comicAppearances === 4043);

    // SVG scorecard + /matchup/ 301
    const svgRes = await fetch(base + "/share/doctor-doom-vs-spider-man.svg");
    assert.equal(svgRes.status, 200);
    assert.ok((await svgRes.text()).includes("Doctor Doom"));
    assert.equal((await fetch(base + "/matchup/doctor-doom-vs-spider-man", { redirect: "manual" })).status, 301);

    // OpenAPI 3.1 (13 paths)
    const oa = await (await fetch(base + "/api/v1/openapi.json")).json();
    assert.equal(oa.info.version, "4.4.0");
    assert.equal(Object.keys(oa.paths).length, 13);

    // Status Report
    const report = await (await fetch(base + "/api/v1/status/report")).json();
    assert.equal(report.version, "4.4.0");
    assert.equal(report.githubDatasets.reposVerified, "4/4");

    // RSS + Sitemap
    const rssXml = await (await fetch(base + "/feed.xml")).text();
    assert.ok(rssXml.includes("Daily Highlight") && rssXml.includes("<enclosure"));
    const sm = await (await fetch(base + "/sitemap.xml")).text();
    assert.equal((sm.match(/<url>/g) || []).length, 1760);
  } finally {
    proc.kill("SIGTERM");
  }
});

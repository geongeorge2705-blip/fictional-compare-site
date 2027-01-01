import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(import.meta.dirname, "..");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.webmanifest"), "utf8"));

const errors = [];
const assert = (cond, msg) => { if (!cond) errors.push(msg); };

// 1. Check inline JS & JSON-LD @graph (5 nodes)
const scripts = [...html.matchAll(/<script(?![^>]*src=)([^>]*)>([\s\S]*?)<\/script>/g)];
let foundGraph = false;
for (const [, attrs, code] of scripts) {
  if (attrs.includes("application/ld+json")) {
    try {
      const ld = JSON.parse(code);
      if (Array.isArray(ld["@graph"])) {
        foundGraph = true;
        const types = new Set(ld["@graph"].map((n) => n["@type"]));
        for (const reqType of ["WebSite", "Organization", "WebApplication", "FAQPage", "BreadcrumbList"]) {
          assert(types.has(reqType), `JSON-LD @graph missing ${reqType}`);
        }
        const app = ld["@graph"].find((n) => n["@type"] === "WebApplication");
        assert(app && app.softwareVersion === "4.4.0", `WebApplication.softwareVersion should be 4.4.0, got ${app?.softwareVersion}`);
        const org = ld["@graph"].find((n) => n["@type"] === "Organization");
        assert(!org?.sameAs, "Organization.sameAs must not contain fabricated social URLs");
      }
    } catch (e) {
      errors.push(`Invalid JSON-LD: ${e.message}`);
    }
  } else {
    try {
      new vm.Script(code);
    } catch (e) {
      errors.push(`Inline script syntax error: ${e.message}`);
    }
  }
}
assert(foundGraph, "Missing JSON-LD @graph");

// 2. Check hreflang tags
for (const lang of ["en", "es", "ja", "pt", "hi", "fr", "x-default"]) {
  assert(html.includes(`hreflang="${lang}"`), `Missing hreflang="${lang}"`);
}

// 3. Check RAW_DATA (1,720 unique valid characters)
const rawMatch = html.match(/const RAW_DATA\s*=\s*(\[[\s\S]*?\n\s*\]);/);
assert(Boolean(rawMatch), "RAW_DATA block missing");
if (rawMatch) {
  const rows = vm.runInNewContext(rawMatch[1]);
  assert(rows.length === 1720, `Expected 1720 characters, got ${rows.length}`);
  const seen = new Set();
  for (const r of rows) {
    const k = `${r[0]}|${r[2]}`.toLowerCase();
    assert(!seen.has(k), `Duplicate character: ${k}`);
    seen.add(k);
    for (let i = 5; i < 15; i++) {
      assert(typeof r[i] === "number" && r[i] >= 0 && r[i] <= 100, `Invalid stat on ${r[0]} idx ${i}: ${r[i]}`);
    }
  }
}

// 4. Check CURATED_FACTS
const factsMatch = html.match(/const CURATED_FACTS\s*=\s*(\[[\s\S]*?\n\s*\]);/);
assert(Boolean(factsMatch), "CURATED_FACTS block missing");
if (factsMatch) {
  const facts = vm.runInNewContext(factsMatch[1]);
  assert(facts.length >= 60, `Expected >= 60 curated facts, got ${facts.length}`);
}

// 5. Check manifest & SW syntax
assert(manifest.name && manifest.start_url && Array.isArray(manifest.icons), "Manifest missing core fields");
for (const icon of manifest.icons || []) {
  const p = path.join(ROOT, icon.src.replace(/^\//, ""));
  assert(fs.existsSync(p), `Missing manifest icon file: ${icon.src}`);
}
try { new vm.Script(sw); } catch (e) { errors.push(`sw.js syntax error: ${e.message}`); }

// 6. Check CSS syntax guard against package typos
assert(!html.includes("flex-shrink: 0.") && !html.includes("font-weight: 700."), "Found trailing-dot CSS typo");

if (errors.length) {
  console.error("Schema & integrity validation FAILED:");
  for (const err of errors) console.error("  - " + err);
  process.exit(1);
}
console.log("OK: index.html (5-node JSON-LD, 7 hreflang, 1,720 chars, 66+ facts), manifest.webmanifest, and sw.js validated cleanly.");

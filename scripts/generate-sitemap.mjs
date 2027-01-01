import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(import.meta.dirname, "..");
const BASE_URL = "https://fictional.cloud.run";
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const serverSrc = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");

function slugify(str) {
  return String(str).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const rawMatch = html.match(/const RAW_DATA\s*=\s*(\[[\s\S]*?\n\s*\]);/);
if (!rawMatch) throw new Error("RAW_DATA not found in index.html");
const rows = vm.runInNewContext(rawMatch[1]);
const seen = new Set();
const ids = rows.map((r) => {
  let id = slugify(`${r[0]}-${r[2]}`);
  if (seen.has(id)) id = `${id}-${seen.size}`;
  seen.add(id);
  return id;
});

const clashMatch = serverSrc.match(/const TOP_CLASHES\s*=\s*(\[[\s\S]*?\n\]);/);
const clashes = clashMatch ? vm.runInNewContext(clashMatch[1]) : [];
const today = new Date().toISOString().slice(0, 10);

const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  `  <url><loc>${BASE_URL}/</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>`,
  ...["directory", "daily", "rankings", "tiers", "simulator", "facts", "bracket"].map(
    (v) => `  <url><loc>${BASE_URL}/#${v}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`
  ),
  ...clashes.map(
    ([a, b]) => `  <url><loc>${BASE_URL}/clash/${slugify(a)}-vs-${slugify(b)}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>0.75</priority></url>`
  ),
  ...ids.map(
    (id) => `  <url><loc>${BASE_URL}/c/${encodeURIComponent(id)}</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>`
  ),
  "</urlset>"
].join("\n");

const outPath = path.join(ROOT, "sitemap.xml");
fs.writeFileSync(outPath, xml, "utf8");
const totalUrls = (xml.match(/<url>/g) || []).length;
console.log(`Generated ${outPath} with ${totalUrls} URLs (${ids.length} characters, ${clashes.length} clashes, 8 core routes).`);

import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const swPath = path.join(ROOT, "sw.js");
const sw = fs.readFileSync(swPath, "utf8");
const tag = process.argv[2] || `v${new Date().toISOString().slice(0, 10).replace(/-/g, "")}`;

const updated = sw
  .replace(/const STATIC_CACHE = "fictional-static-[^"]+";/, `const STATIC_CACHE = "fictional-static-${tag}";`)
  .replace(/const WIKI_CACHE = "fictional-wiki-sw-[^"]+";/, `const WIKI_CACHE = "fictional-wiki-sw-${tag}";`)
  .replace(/const IMG_CACHE = "fictional-portraits-[^"]+";/, `const IMG_CACHE = "fictional-portraits-${tag}";`);

if (updated === sw) {
  console.log(`sw.js cache suffix already set to ${tag}`);
} else {
  fs.writeFileSync(swPath, updated, "utf8");
  console.log(`Bumped sw.js cache names to suffix "${tag}"`);
}

import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const PULSE_FILE = path.join(ROOT, "data", "live-pulse.json");
const REPORTS_DIR = path.join(ROOT, "docs", "daily-reports");
const MODEL = process.env.OPENCODE_MODEL || "opencode/deepseek-v4.1-flash-free";
const IS_SUNDAY = new Date().getUTCDay() === 0 || process.argv.includes("--weekly");
const SKIP_OPENCODE = process.argv.includes("--no-opencode");

function buildFallbackHighlight(p) {
  const top = p.wikiLeaderboard?.[0];
  const riser = [...(p.wikiLeaderboard || [])].sort((a, b) => (b.trendPct || 0) - (a.trendPct || 0))[0];
  const spike = p.wikiSpikes?.[0];
  const ani = p.aniListTop?.[0];
  const parts = [];
  if (top) parts.push(`${top.name} leads with ${top.views7d.toLocaleString("en-US")} Wikipedia reads (7d)`);
  if (riser && riser.trendPct > 0) parts.push(`${riser.name} climbs fastest (+${riser.trendPct}%)`);
  if (spike) parts.push(`${spike.title} hits #${spike.wikiRank} on Wikipedia`);
  if (ani) parts.push(`${ani.name} tops AniList (${ani.favorites.toLocaleString("en-US")} favorites)`);
  return {
    headline: top && riser ? `${top.name} leads. ${riser.name} is surging.` : `Daily Multiverse Pulse (${p.date})`,
    body: parts.join(". ") + ".",
    model: "deterministic-fallback",
    generatedAt: new Date().toISOString()
  };
}

function runOpenCodeHighlight(pulse) {
  const homeBin = path.join(process.env.HOME || "", ".opencode", "bin", "opencode");
  const bin = fs.existsSync(homeBin) ? homeBin : "opencode";
  const top3 = (pulse.wikiLeaderboard || []).slice(0, 3).map((c) => `${c.name}: ${c.views7d.toLocaleString("en-US")} reads/7d (${c.trendPct >= 0 ? "+" : ""}${c.trendPct}%)`).join("; ");
  const spike = pulse.wikiSpikes?.[0] ? `${pulse.wikiSpikes[0].title} #${pulse.wikiSpikes[0].wikiRank} (${pulse.wikiSpikes[0].views.toLocaleString("en-US")} reads/d)` : "n/a";
  const ani = pulse.aniListTop?.[0] ? `${pulse.aniListTop[0].name} (${pulse.aniListTop[0].favorites.toLocaleString("en-US")} favorites)` : "n/a";
  const prompt = [
    `Today is ${pulse.date}. Do NOT call tools or edit files.`,
    `Live stats: ${top3}. Top Wikipedia spike: ${spike}. AniList #1: ${ani}.`,
    `Return ONLY valid JSON with keys "headline" (max 10 words, catchy) and "body" (max 38 words, factual, plain text, no markdown).`
  ].join(" ");

  try {
    const res = spawnSync(bin, ["run", "--standalone", "-m", MODEL], {
      cwd: ROOT,
      input: prompt,
      encoding: "utf8",
      timeout: 45000,
      maxBuffer: 1024 * 1024
    });
    if (res.status !== 0 || !res.stdout) return null;
    const jsonMatch = res.stdout.match(/\{[\s\S]*?"headline"[\s\S]*?"body"[\s\S]*?\}/);
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]);
    if (typeof parsed.headline === "string" && typeof parsed.body === "string") {
      return {
        headline: parsed.headline.trim().slice(0, 120),
        body: parsed.body.trim().slice(0, 320),
        model: MODEL,
        generatedAt: new Date().toISOString()
      };
    }
  } catch {}
  return null;
}

function main() {
  // 1. Pull real live data (deep 20-char sync on Sundays or --weekly)
  const syncArgs = [path.join(ROOT, "scripts", "live-data-sync.mjs")];
  if (IS_SUNDAY) syncArgs.push("--weekly");
  execFileSync(process.execPath, syncArgs, { cwd: ROOT, stdio: "inherit" });

  // 1b. Refresh open-source GitHub datasets weekly (or if missing)
  const ghFile = path.join(ROOT, "data", "github-enrichment.json");
  if (IS_SUNDAY || !fs.existsSync(ghFile)) {
    execFileSync(process.execPath, [path.join(ROOT, "scripts", "sync-github-sources.mjs")], { cwd: ROOT, stdio: "inherit" });
  }

  // 2. Ask OpenCode (opencode/deepseek-v4.1-flash-free) for today's daily highlight copy
  const pulse = JSON.parse(fs.readFileSync(PULSE_FILE, "utf8"));
  const aiHighlight = SKIP_OPENCODE ? null : runOpenCodeHighlight(pulse);
  pulse.dailyHighlight = aiHighlight || pulse.dailyHighlight?.date === pulse.date
    ? (aiHighlight || pulse.dailyHighlight)
    : buildFallbackHighlight(pulse);
  pulse.dailyHighlight.date = pulse.date;
  pulse.coordinatedWith = aiHighlight ? `OpenCode (${MODEL})` : "deterministic-fallback";
  fs.writeFileSync(PULSE_FILE, JSON.stringify(pulse, null, 2) + "\n", "utf8");

  // 3. Write concise daily markdown report
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const reportPath = path.join(REPORTS_DIR, `${pulse.date}.md`);
  const md = [
    `# fictional Daily Report — ${pulse.date}`,
    ``,
    `- **Sync Mode:** \`${pulse.mode}\``,
    `- **Coordinated Model:** \`${pulse.coordinatedWith}\``,
    `- **Daily Highlight:** **${pulse.dailyHighlight.headline}** — ${pulse.dailyHighlight.body}`,
    `- **Top 7-Day Wiki Leaders:** ${(pulse.wikiLeaderboard || []).slice(0, 5).map((c) => `${c.name} (${c.views7d.toLocaleString("en-US")})`).join(", ")}`,
    `- **#1 Viral Spike:** ${pulse.wikiSpikes?.[0] ? `${pulse.wikiSpikes[0].title} (#${pulse.wikiSpikes[0].wikiRank})` : "n/a"}`,
    `- **#1 AniList:** ${pulse.aniListTop?.[0] ? `${pulse.aniListTop[0].name} (${pulse.aniListTop[0].favorites.toLocaleString("en-US")})` : "n/a"}`,
    ``
  ].join("\n");
  fs.writeFileSync(reportPath, md, "utf8");
  console.log(`[daily-opencode-cycle] Highlight by ${pulse.coordinatedWith}: "${pulse.dailyHighlight.headline}"`);
  console.log(`[daily-opencode-cycle] Saved ${reportPath}`);
}

main();

// Builds all four regions from this one codebase into a single dist/:
//   US at the root (/), AU at /au/, India at /in/, UAE at /uae/.
// Each region is built on its own (REGION=<id>) into .build/<id>, then copied into place.
// Usage: npm run build:all   (then `npm start` serves dist/)
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";

const REGIONS = ["us", "au", "in", "uae"];
const TMP = ".build";
const DIST = "dist";

// With a database configured, pull the CMS content first so a fresh deploy already carries it.
// The build step cannot always reach Postgres (Railway's private network is runtime-only), so a
// failed pull is not fatal: the server rebuilds the affected regions on its first start instead.
let pulled = false;
if (process.env.DATABASE_URL) {
  const r = spawnSync("node", ["tools/cms/pull.mjs"], { stdio: "inherit" });
  pulled = r.status === 0;
  if (!pulled) console.warn("CMS pull failed; building without CMS content (the server will rebuild on start).");
}

rmSync(DIST, { recursive: true, force: true });
rmSync(TMP, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

for (const region of REGIONS) {
  const out = `${TMP}/${region}`;
  console.log(`\n=== Building ${region} ===`);
  const env = { ...process.env, REGION: region, OUT_DIR: out };
  for (const cmd of [["npx", "astro", "build"], ["node", "tools/images/optimize.mjs"]]) {
    const r = spawnSync(cmd[0], cmd.slice(1), { stdio: "inherit", env, shell: process.platform === "win32" });
    if (r.status !== 0) {
      console.error(`Build failed for region "${region}" (${cmd.join(" ")}).`);
      process.exit(r.status ?? 1);
    }
  }
  // US owns the root; the others live in their own folder.
  cpSync(out, region === "us" ? DIST : `${DIST}/${region}`, { recursive: true });
}

rmSync(TMP, { recursive: true, force: true });

if (pulled) {
  const at = new Date().toISOString();
  writeFileSync(`${DIST}/.cms-built.json`, JSON.stringify(Object.fromEntries(REGIONS.map((r) => [r, at]))));
}

// The admin app (cms/): a small server build, mounted next to dist/ by tools/serve-dist.mjs.
if (process.env.DATABASE_URL || process.env.BUILD_CMS === "1") {
  console.log("\n=== Building the admin (cms/) ===");
  const r = spawnSync("npx", ["astro", "build", "--root", "cms"], { stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) {
    console.error("Admin build failed.");
    process.exit(r.status ?? 1);
  }
}

console.log(`\nDone: ${DIST}/ holds / (us), /au/, /in/, /uae/.`);

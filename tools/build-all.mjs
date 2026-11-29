// Builds all four regions from this one codebase into a single dist/:
//   US at the root (/), AU at /au/, India at /in/, UAE at /uae/.
// Each region is built on its own (REGION=<id>) into .build/<id>, then copied into place.
// Usage: npm run build:all   (then `npm start` serves dist/ and the per-request pages)
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync } from "node:fs";

const REGIONS = ["us", "au", "in", "uae"];
const TMP = ".build";
const DIST = "dist";
const SERVER = "dist-server";

rmSync(DIST, { recursive: true, force: true });
rmSync(SERVER, { recursive: true, force: true });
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
  // US owns the root; the others live in their own folder. The pages rendered per request (blog, events,
  // white papers, sitemaps) come from the region's server build, which tools/serve-dist.mjs mounts.
  cpSync(`${out}/client`, region === "us" ? DIST : `${DIST}/${region}`, { recursive: true });
  cpSync(`${out}/server`, `${SERVER}/${region}`, { recursive: true });
}

rmSync(TMP, { recursive: true, force: true });

// The admin app (cms/): a small server build, mounted next to dist/ by tools/serve-dist.mjs once
// DATABASE_URL is set at run time (the build itself does not need the database).
console.log("\n=== Building the admin (cms/) ===");
const admin = spawnSync("npx", ["astro", "build", "--root", "cms"], { stdio: "inherit", shell: process.platform === "win32" });
if (admin.status !== 0) {
  console.error("Admin build failed.");
  process.exit(admin.status ?? 1);
}

console.log(`\nDone: ${DIST}/ holds / (us), /au/, /in/, /uae/; ${SERVER}/ holds each region's server for the per-request pages.`);

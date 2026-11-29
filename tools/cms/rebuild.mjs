// Rebuilds only the given regions from the CMS and swaps them into dist/ while the server keeps
// running (the static server reads files per request). Used by the admin's Publish button and
// by the startup sync; also handy by hand:
//   node tools/cms/rebuild.mjs au in
//   node tools/cms/rebuild.mjs --no-pull au        (reuse the JSON already in src/data/cms)
// Region builds follow tools/build-all.mjs exactly (REGION + OUT_DIR, then the image optimiser).
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ALL_REGIONS, pull } from "./pull.mjs";

const TMP = ".build";
const DIST = "dist";
const MARKER = join(DIST, ".cms-built.json");
const REGION_DIRS = new Set(ALL_REGIONS.filter((r) => r !== "us"));

/** Makes `dest` match `src`: copy everything first, then drop what is no longer there. */
const syncDir = (src, dest, keep = new Set()) => {
  mkdirSync(dest, { recursive: true });
  const wanted = new Set(readdirSync(src));
  for (const name of wanted) {
    const from = join(src, name);
    const to = join(dest, name);
    if (statSync(from).isDirectory()) {
      if (existsSync(to) && !statSync(to).isDirectory()) rmSync(to, { force: true });
      syncDir(from, to);
    } else {
      if (existsSync(to) && statSync(to).isDirectory()) rmSync(to, { recursive: true, force: true });
      copyFileSync(from, to);
    }
  }
  for (const name of readdirSync(dest)) {
    if (!wanted.has(name) && !keep.has(name)) rmSync(join(dest, name), { recursive: true, force: true });
  }
};

export const readMarker = () => {
  try {
    return JSON.parse(readFileSync(MARKER, "utf8"));
  } catch {
    return {};
  }
};

export const writeMarker = (regions) => {
  mkdirSync(DIST, { recursive: true });
  const next = { ...readMarker() };
  const at = new Date().toISOString();
  for (const region of regions) next[region] = at;
  writeFileSync(MARKER, JSON.stringify(next));
};

export async function rebuild(regions, { pullFirst = true, log = console.log } = {}) {
  if (pullFirst) await pull(regions, { log });
  for (const region of regions) {
    const out = `${TMP}/${region}`;
    log(`\n=== Building ${region} ===`);
    rmSync(out, { recursive: true, force: true });
    const env = { ...process.env, REGION: region, OUT_DIR: out };
    for (const cmd of [["npx", "astro", "build"], ["node", "tools/images/optimize.mjs"]]) {
      const r = spawnSync(cmd[0], cmd.slice(1), { env, encoding: "utf8", shell: process.platform === "win32", maxBuffer: 1 << 28 });
      const tail = `${r.stdout || ""}${r.stderr || ""}`.split("\n").slice(-25).join("\n");
      if (r.status !== 0) {
        log(tail);
        throw new Error(`Build failed for region "${region}" (${cmd.join(" ")}).`);
      }
      log(`${cmd.join(" ")}: ok`);
    }
    if (region === "us") syncDir(out, DIST, new Set([...REGION_DIRS, ".cms-built.json"]));
    else syncDir(out, join(DIST, region));
    writeMarker([region]);
    rmSync(out, { recursive: true, force: true });
    log(`Published ${region} into ${DIST}/${region === "us" ? "" : region}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const regions = args.filter((a) => ALL_REGIONS.includes(a));
  rebuild(regions.length ? regions : ALL_REGIONS, { pullFirst: !args.includes("--no-pull") }).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}

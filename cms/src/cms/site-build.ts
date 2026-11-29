import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  activeBuild,
  getPool,
  insertBuild,
  markRegionsBuilding,
  markRegionsBuilt,
  markRegionsDirtyAgain,
  regionStates,
  updateBuild,
} from "@/cms/db";
import { cmsEnv } from "@/cms/env";
import { cleanRegions, REGION_IDS, type RegionId } from "@/cms/regions";

/* Turns saved content into live pages. The public sites are static, so "publish" runs
   tools/cms/rebuild.mjs for the regions that changed and swaps them into dist/ while the
   server keeps serving. Builds run one at a time; a request made during a build waits its turn. */

const root = (): string => process.cwd();
const queue: { id: number; regions: RegionId[] }[] = [];
let running = false;

export const rebuildEnabled = (): boolean => cmsEnv("CMS_REBUILD") !== "0" && existsSync(join(root(), "tools/cms/rebuild.mjs"));

const runOne = async (job: { id: number; regions: RegionId[] }): Promise<void> => {
  await markRegionsBuilding(job.regions);
  await updateBuild(job.id, { status: "running", started: true, log: "" });

  let log = "";
  let flushed = 0;
  const flush = async (force = false) => {
    if (!force && log.length - flushed < 400) return;
    flushed = log.length;
    await updateBuild(job.id, { status: "running", log: log.slice(-20000) }).catch(() => {});
  };

  const exitCode = await new Promise<number>((resolve) => {
    const child = spawn(process.execPath, ["tools/cms/rebuild.mjs", ...job.regions], {
      cwd: root(),
      env: { ...process.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const take = (chunk: Buffer) => {
      log += chunk.toString();
      void flush();
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    child.on("error", (error) => {
      log += `\n${error.message}\n`;
      resolve(1);
    });
    child.on("close", (code) => resolve(code ?? 1));
  });

  if (exitCode === 0) {
    await markRegionsBuilt(job.regions);
    await updateBuild(job.id, { status: "done", finished: true, log: log.slice(-20000) });
  } else {
    await markRegionsDirtyAgain(job.regions);
    await updateBuild(job.id, { status: "failed", finished: true, log: log.slice(-20000) });
  }
};

const drain = async (): Promise<void> => {
  if (running) return;
  running = true;
  try {
    for (let job = queue.shift(); job; job = queue.shift()) {
      try {
        await runOne(job);
      } catch (error) {
        console.error("Site build crashed", error);
        await markRegionsDirtyAgain(job.regions).catch(() => {});
        await updateBuild(job.id, {
          status: "failed",
          finished: true,
          log: error instanceof Error ? error.message : "Build crashed.",
        }).catch(() => {});
      }
    }
  } finally {
    running = false;
  }
};

/** Queues a rebuild of these regions. Returns the build id, or null when rebuilding is switched off. */
export const requestPublish = async (
  regions: RegionId[],
  requestedBy: number | null,
): Promise<{ id: number } | { error: string }> => {
  const wanted = cleanRegions(regions);
  if (!wanted.length) return { error: "Pick at least one region." };
  if (!rebuildEnabled()) {
    return { error: "Rebuilding from the admin is switched off on this server (CMS_REBUILD=0 or no tools/cms)." };
  }
  const id = await insertBuild(wanted, requestedBy);
  queue.push({ id, regions: wanted });
  void drain();
  return { id };
};

/** Regions that have unpublished changes. */
export const dirtyRegions = async (): Promise<RegionId[]> =>
  (await regionStates()).filter((row) => row.dirty).map((row) => row.region);

const markerOf = (): Record<string, string> => {
  try {
    return JSON.parse(readFileSync(join(root(), "dist/.cms-built.json"), "utf8")) as Record<string, string>;
  } catch {
    return {};
  }
};

let started = false;

/** On boot, rebuild regions that have published content the current dist/ does not carry
    (a fresh deploy starts from an empty dist/, and the build step cannot always reach the database). */
export const syncOnStartup = async (): Promise<void> => {
  if (started) return;
  started = true;
  if (!rebuildEnabled()) return;
  const { rows } = await getPool().query<{ region: RegionId }>(
    `SELECT DISTINCT er.region FROM entry_regions er JOIN entries e ON e.id = er.entry_id WHERE e.status = 'published'`,
  );
  const marker = markerOf();
  const missing = REGION_IDS.filter((region) => rows.some((row) => row.region === region) && !marker[region]);
  if (missing.length && !(await activeBuild())) await requestPublish(missing, null);
};

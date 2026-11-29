import type { Kind } from "@/cms/db";

export type Frequency = "daily" | "weekly" | "monthly";

export const KINDS: Kind[] = ["blog", "whitepaper", "event"];

export const KIND_LABEL: Record<Kind, string> = {
  blog: "Blog",
  whitepaper: "White papers",
  event: "Events",
};

export const KIND_COLOR: Record<Kind, string> = {
  blog: "#3b5bdb",
  whitepaper: "#0f766e",
  event: "#b45309",
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Today as YYYY-MM-DD in local calendar. */
export const todayIso = (now = new Date()): string => {
  const y = now.getFullYear();
  const m = pad(now.getMonth() + 1);
  const d = pad(now.getDate());
  return `${y}-${m}-${d}`;
};

/** Inclusive month ending today (30 calendar days back). */
export const defaultRange = (now = new Date()): { from: string; to: string } => {
  const to = todayIso(now);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
  return { from: todayIso(start), to };
};

export const parseIsoDate = (value: string | null | undefined): string | null => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : value;
};

export const parseFrequency = (value: string | null | undefined): Frequency => {
  if (value === "weekly" || value === "monthly") return value;
  return "daily";
};

const utcDay = (iso: string): Date => new Date(`${iso}T00:00:00Z`);

const dayKey = (d: Date): string => d.toISOString().slice(0, 10);

/** Monday-start ISO week key (YYYY-MM-DD of that Monday). */
const weekKey = (d: Date): string => {
  const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const weekday = day.getUTCDay() || 7; // Mon=1 … Sun=7
  day.setUTCDate(day.getUTCDate() - (weekday - 1));
  return dayKey(day);
};

const monthKey = (d: Date): string => d.toISOString().slice(0, 7);

const bucketKey = (d: Date, freq: Frequency): string => {
  if (freq === "weekly") return weekKey(d);
  if (freq === "monthly") return monthKey(d);
  return dayKey(d);
};

const labelFor = (key: string, freq: Frequency): string => {
  if (freq === "monthly") {
    const [y, m] = key.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
  }
  if (freq === "weekly") {
    const d = utcDay(key);
    return `Week of ${d.toLocaleString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
  }
  const d = utcDay(key);
  return d.toLocaleString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
};

const nextBucket = (key: string, freq: Frequency): string => {
  if (freq === "monthly") {
    const [y, m] = key.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1, 1));
    d.setUTCMonth(d.getUTCMonth() + 1);
    return monthKey(d);
  }
  if (freq === "weekly") {
    const d = utcDay(key);
    d.setUTCDate(d.getUTCDate() + 7);
    return dayKey(d);
  }
  const d = utcDay(key);
  d.setUTCDate(d.getUTCDate() + 1);
  return dayKey(d);
};

const enumerateBuckets = (from: string, to: string, freq: Frequency): string[] => {
  const start = utcDay(from);
  const end = utcDay(to);
  let cursor = bucketKey(start, freq);
  const last = bucketKey(end, freq);
  const keys: string[] = [];
  let guard = 0;
  while (cursor <= last && guard < 4000) {
    keys.push(cursor);
    cursor = nextBucket(cursor, freq);
    guard += 1;
  }
  return keys;
};

export type PublishSeries = {
  labels: string[];
  keys: string[];
  series: Record<Kind, number[]>;
  totals: Record<Kind, number> & { all: number };
};

export const buildPublishSeries = (
  rows: { kind: Kind; published_at: Date }[],
  from: string,
  to: string,
  freq: Frequency,
): PublishSeries => {
  const keys = enumerateBuckets(from, to, freq);
  const index = new Map(keys.map((k, i) => [k, i]));
  const series: Record<Kind, number[]> = {
    blog: keys.map(() => 0),
    whitepaper: keys.map(() => 0),
    event: keys.map(() => 0),
  };
  const totals: Record<Kind, number> & { all: number } = {
    blog: 0,
    whitepaper: 0,
    event: 0,
    all: 0,
  };

  for (const row of rows) {
    const when = row.published_at instanceof Date ? row.published_at : new Date(row.published_at);
    if (Number.isNaN(when.getTime())) continue;
    const key = bucketKey(when, freq);
    const i = index.get(key);
    if (i === undefined) continue;
    if (!KINDS.includes(row.kind)) continue;
    series[row.kind][i] += 1;
    totals[row.kind] += 1;
    totals.all += 1;
  }

  return {
    labels: keys.map((k) => labelFor(k, freq)),
    keys,
    series,
    totals,
  };
};

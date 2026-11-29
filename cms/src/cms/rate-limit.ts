/* A small in-memory limiter. One Railway instance serves the admin, so a per-process
   counter is enough to slow down password guessing and API hammering. */

const hits = new Map<string, number[]>();

export const allowRate = (key: string, max: number, windowMs: number): boolean => {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
  if (recent.length >= max) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) {
    for (const [name, list] of hits) {
      if (!list.some((at) => now - at < windowMs)) hits.delete(name);
    }
  }
  return true;
};

export const clientIp = (request: Request): string => {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip")?.trim() || "";
};

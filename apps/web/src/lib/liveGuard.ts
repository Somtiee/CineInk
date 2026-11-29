/**
 * Proxy-side controls for LIVE mode (Prompt 6). The worker enforces the real limits
 * (guards.py); these are a second layer so a misbehaving tab cannot hammer it.
 *
 * - CINEINK_LIVE_DISABLED=1 on Vercel refuses every job path with 503 (status,
 *   evidence and admin paths stay open so the operator can see and stop things).
 * - A per-instance sliding-window limit on job POSTs (CINEINK_LIVE_MAX_PER_MIN, default 20).
 *   Serverless instances do not share memory, so this is best-effort by design.
 */

export const STATUS_PATHS = /^v1\/(capabilities|evidence)$/;
export const ADMIN_PATHS = /^v1\/(admin\/(disable|enable|warmup)|jobs\/cancel)$/;
export const JOB_PATHS = /^v1\/(story\/direct|images\/render|consistency\/score|voice\/synthesize|motion\/render)$/;

export function proxyDisabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.CINEINK_LIVE_DISABLED === "1";
}

export function maxPerMinute(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.CINEINK_LIVE_MAX_PER_MIN ?? 20);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 20;
}

export class SlidingWindow {
  private hits: number[] = [];
  constructor(
    private limit: number,
    private windowMs = 60_000,
    private now: () => number = Date.now,
  ) {}

  /** Records a hit and returns true when allowed; false (no hit recorded) when over the limit. */
  take(): boolean {
    const t = this.now();
    this.hits = this.hits.filter((h) => h > t - this.windowMs);
    if (this.hits.length >= this.limit) return false;
    this.hits.push(t);
    return true;
  }

  retryAfterSec(): number {
    const oldest = this.hits[0];
    return oldest == null ? 0 : Math.max(1, Math.ceil((oldest + this.windowMs - this.now()) / 1000));
  }
}

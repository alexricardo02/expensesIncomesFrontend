const ATTEMPT_TIMEOUTS_MS = [6000, 28000];

/** Time a server page may spend loading data. Below its maxDuration of 60 s, so it can still show an error. */
export const PAGE_DEADLINE_MS = 50_000;

export type FetchFailure = { ok: false; coldStart: boolean; data: null };
export type FetchResult = { ok: true; coldStart: false; data: any } | FetchFailure;

/**
 * GET from the backend for server components, with one retry for a cold start.
 * `coldStart` means the backend did not answer or answered with a 5xx.
 * If `options.signal` aborts, it gives up without retrying.
 */
export async function fetchWithRetry(url: string, options: RequestInit = {}): Promise<FetchResult> {
  const deadline = options.signal;

  for (const attemptTimeout of ATTEMPT_TIMEOUTS_MS) {
    if (deadline?.aborted) break;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), attemptTimeout);
    const signal = deadline ? AbortSignal.any([deadline, controller.signal]) : controller.signal;

    try {
      const res = await fetch(url, { ...options, signal, cache: "no-store" });
      if (res.status >= 500) continue;
      if (!res.ok) return { ok: false, coldStart: false, data: null };
      return { ok: true, coldStart: false, data: await res.json() };
    } catch {
      // Timeout, network error or unreadable answer: try again if there is an attempt left.
    } finally {
      clearTimeout(timeoutId);
    }
  }
  return { ok: false, coldStart: true, data: null };
}
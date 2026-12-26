import { isServiceUnavailable } from "./serviceError";

const ATTEMPT_TIMEOUTS_MS = [6000, 28000];

/** Time a server page may spend loading data. Below its maxDuration of 60 s, so it can still show an error. */
export const PAGE_DEADLINE_MS = 50_000;

export interface FetchFailure {
  ok: false;
  /** The backend did not answer, or it said that it cannot do so right now. */
  unavailable: boolean;
  /** Status of the last answer, or null if there was none. */
  status: number | null;
}
export type FetchResult = { ok: true; data: any } | FetchFailure;

/**
 * GET from the backend for server components, with one retry for a cold start.
 * If `options.signal` aborts, it gives up without retrying.
 */
export async function fetchWithRetry(url: string, options: RequestInit = {}): Promise<FetchResult> {
  const deadline = options.signal;
  let status: number | null = null;

  for (const attemptTimeout of ATTEMPT_TIMEOUTS_MS) {
    if (deadline?.aborted) break;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), attemptTimeout);
    const signal = deadline ? AbortSignal.any([deadline, controller.signal]) : controller.signal;

    try {
      status = null;
      const res = await fetch(url, { ...options, signal, cache: "no-store" });
      if (res.ok) return { ok: true, data: await res.json() };
      status = res.status;
      if (status < 500) break;
    } catch {
      // Timeout, network error or unreadable answer: try again if there is an attempt left.
    } finally {
      clearTimeout(timeoutId);
    }
  }
  return { ok: false, unavailable: status === null || isServiceUnavailable(status), status };
}
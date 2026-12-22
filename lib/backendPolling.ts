/** How often /unavailable asks whether the backend is up again. */
export const MAX_POLL_ATTEMPTS = 12;

const FIRST_DELAY_MS = 2000;
const BACKOFF_FACTOR = 1.5;
const MAX_DELAY_MS = 10_000;

/** Delay before poll number `attempt` (0-based): 2 s, 3 s, 4.5 s, ... capped at 10 s. */
export function pollDelay(attempt: number): number {
  return Math.min(Math.round(FIRST_DELAY_MS * BACKOFF_FACTOR ** attempt), MAX_DELAY_MS);
}

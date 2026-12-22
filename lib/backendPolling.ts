/** How often /unavailable asks whether the backend is up again. */
export const MAX_POLL_ATTEMPTS = 12;

const FIRST_DELAY_MS = 2000;
const BACKOFF_FACTOR = 1.5;
const MAX_DELAY_MS = 10_000;

const STORAGE_KEY = "backend-poll";
/** A stored attempt count older than this belongs to an earlier outage. */
const STALE_AFTER_MS = 5 * 60_000;

/** Delay before poll number `attempt` (0-based): 2 s, 3 s, 4.5 s, ... capped at 10 s. */
export function pollDelay(attempt: number): number {
  return Math.min(Math.round(FIRST_DELAY_MS * BACKOFF_FACTOR ** attempt), MAX_DELAY_MS);
}

export interface PollStore {
  /** False when storage cannot be used, so the count is lost on reload. */
  persistent: boolean;
  read(): number;
  write(attempt: number): void;
  clear(): void;
}

/**
 * Keeps the attempt count across reloads of /unavailable.
 *
 * WHY: Liveness can be UP while the refresh still fails (PostgreSQL or Redis is
 * down). Each reload then lands on /unavailable again; without a stored count the
 * backoff would restart every time and the page would reload without end.
 */
export function createPollStore(getStorage: () => Storage, now: () => number = Date.now): PollStore {
  let storage: Storage | null = null;
  try {
    const candidate = getStorage();
    const probe = `${STORAGE_KEY}-probe`;
    candidate.setItem(probe, "1");
    candidate.removeItem(probe);
    storage = candidate;
  } catch {
    storage = null;
  }

  let memory = 0;
  return {
    persistent: storage !== null,
    read() {
      if (!storage) return memory;
      try {
        const saved = JSON.parse(storage.getItem(STORAGE_KEY) ?? "null");
        const fresh = typeof saved?.at === "number" && now() - saved.at <= STALE_AFTER_MS;
        return fresh && Number.isInteger(saved.attempt) && saved.attempt >= 0 ? saved.attempt : 0;
      } catch {
        return 0;
      }
    },
    write(attempt) {
      memory = attempt;
      try {
        storage?.setItem(STORAGE_KEY, JSON.stringify({ attempt, at: now() }));
      } catch {
        // Storage became unavailable; the in-memory count still bounds this page load.
      }
    },
    clear() {
      memory = 0;
      try {
        storage?.removeItem(STORAGE_KEY);
      } catch {
        // Nothing to clear.
      }
    },
  };
}

/**
 * Without storage the count cannot survive a reload, so only one automatic
 * reload is allowed: if this load already is a reload, show the retry button.
 */
export function autoReloadAllowed({ persistent, wasReloaded }: { persistent: boolean; wasReloaded: boolean }): boolean {
  return persistent || !wasReloaded;
}

/**
 * Polls with backoff, continuing from the stored attempt count.
 * "reload" means the backend looks up and the page should reload the original URL;
 * "gave-up" means the retry button should be shown.
 */
export async function pollUntilUp(options: {
  store: PollStore;
  autoReload: boolean;
  isUp: () => Promise<boolean>;
  wait: (ms: number) => Promise<void>;
  isCancelled?: () => boolean;
}): Promise<"reload" | "gave-up" | "cancelled"> {
  const { store, autoReload, isUp, wait, isCancelled = () => false } = options;
  if (!autoReload) return "gave-up";

  let attempt = store.read();
  while (attempt < MAX_POLL_ATTEMPTS) {
    await wait(pollDelay(attempt));
    if (isCancelled()) return "cancelled";
    attempt += 1;
    store.write(attempt);
    let up = false;
    try {
      up = await isUp();
    } catch {
      up = false;
    }
    if (isCancelled()) return "cancelled";
    if (up) return "reload";
  }
  return "gave-up";
}

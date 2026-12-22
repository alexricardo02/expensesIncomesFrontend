import { describe, expect, it } from "vitest";
import {
  MAX_POLL_ATTEMPTS,
  autoReloadAllowed,
  createPollStore,
  pollDelay,
  pollUntilUp,
} from "@/lib/backendPolling";

describe("pollDelay", () => {
  it("backs off from 2 s and never waits more than 10 s", () => {
    const delays = Array.from({ length: MAX_POLL_ATTEMPTS }, (_, i) => pollDelay(i));

    expect(delays[0]).toBe(2000);
    expect(delays[1]).toBe(3000);
    for (let i = 1; i < delays.length; i++) expect(delays[i]).toBeGreaterThanOrEqual(delays[i - 1]);
    expect(Math.max(...delays)).toBe(10_000);
  });

  it("keeps polling long enough to cover a Render cold start", () => {
    const total = Array.from({ length: MAX_POLL_ATTEMPTS }, (_, i) => pollDelay(i)).reduce((a, b) => a + b, 0);

    expect(total).toBeGreaterThanOrEqual(60_000);
    expect(total).toBeLessThanOrEqual(180_000);
  });
});

/** A sessionStorage stand-in that survives the simulated reloads. */
class MemoryStorage {
  private data = new Map<string, string>();
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
}

const brokenStorage = () => ({
  getItem: () => {
    throw new DOMException("denied", "SecurityError");
  },
  setItem: () => {
    throw new DOMException("denied", "SecurityError");
  },
  removeItem: () => {
    throw new DOMException("denied", "SecurityError");
  },
});

/**
 * Simulates /unavailable across page loads. Each "reload" outcome loads the page
 * again; `refreshWorks` says whether that reload gets past the middleware (the
 * real page renders) or lands on /unavailable again.
 */
async function simulate(options: {
  storage: () => unknown;
  livenessUp: (check: number) => boolean;
  refreshWorks: (reload: number) => boolean;
}) {
  let now = 1_000_000;
  let checks = 0;
  let reloads = 0;
  const delays: number[] = [];
  // One tab: the same storage object survives every reload.
  const storage = options.storage() as Storage;

  for (let load = 0; load < 100; load++) {
    const store = createPollStore(() => storage, () => now);
    const outcome = await pollUntilUp({
      store,
      autoReload: autoReloadAllowed({ persistent: store.persistent, wasReloaded: load > 0 }),
      wait: async (ms) => {
        delays.push(ms);
        now += ms;
      },
      isUp: async () => options.livenessUp(checks++),
    });
    if (outcome === "gave-up") return { result: "gave-up", reloads, checks, delays };
    reloads++;
    if (options.refreshWorks(reloads)) return { result: "recovered", reloads, checks, delays };
  }
  return { result: "endless", reloads, checks, delays };
}

const fullSchedule = Array.from({ length: MAX_POLL_ATTEMPTS }, (_, i) => pollDelay(i));

describe("/unavailable polling across reloads", () => {
  it("stops at the maximum when liveness is UP but the refresh keeps failing", async () => {
    const run = await simulate({
      storage: () => new MemoryStorage(),
      livenessUp: () => true,
      refreshWorks: () => false,
    });

    expect(run.result).toBe("gave-up");
    expect(run.reloads).toBeLessThanOrEqual(MAX_POLL_ATTEMPTS);
    // The backoff carries on across reloads instead of starting again at 2 s.
    expect(run.delays).toEqual(fullSchedule);
  });

  it("still recovers by itself from a normal cold start", async () => {
    const run = await simulate({
      storage: () => new MemoryStorage(),
      livenessUp: (check) => check >= 5,
      refreshWorks: () => true,
    });

    expect(run.result).toBe("recovered");
    expect(run.reloads).toBe(1);
    expect(run.delays).toEqual(fullSchedule.slice(0, 6));
  });

  it("reloads at most once when storage is not available", async () => {
    const run = await simulate({ storage: brokenStorage, livenessUp: () => true, refreshWorks: () => false });

    expect(run.result).toBe("gave-up");
    expect(run.reloads).toBe(1);
  });

  it("still recovers from a cold start when storage is not available", async () => {
    const run = await simulate({ storage: brokenStorage, livenessUp: (check) => check >= 3, refreshWorks: () => true });

    expect(run.result).toBe("recovered");
    expect(run.reloads).toBe(1);
  });
});

describe("createPollStore", () => {
  it("ignores a stored count older than 5 minutes", () => {
    const storage = new MemoryStorage();
    let now = 0;
    createPollStore(() => storage as unknown as Storage, () => now).write(7);

    now = 4 * 60_000;
    expect(createPollStore(() => storage as unknown as Storage, () => now).read()).toBe(7);
    now = 5 * 60_000 + 1;
    expect(createPollStore(() => storage as unknown as Storage, () => now).read()).toBe(0);
  });

  it("starts again from zero after clear (the retry button)", () => {
    const storage = new MemoryStorage();
    const store = createPollStore(() => storage as unknown as Storage, () => 0);
    store.write(MAX_POLL_ATTEMPTS);

    store.clear();

    expect(createPollStore(() => storage as unknown as Storage, () => 0).read()).toBe(0);
  });

  it("ignores a corrupt stored value", () => {
    const storage = new MemoryStorage();
    storage.setItem("backend-poll", "{not json");

    expect(createPollStore(() => storage as unknown as Storage, () => 0).read()).toBe(0);
  });

  it("reports storage as unavailable when it throws, without throwing itself", () => {
    const store = createPollStore(brokenStorage as unknown as () => Storage, () => 0);

    expect(store.persistent).toBe(false);
    expect(() => store.write(3)).not.toThrow();
    expect(() => store.clear()).not.toThrow();
    expect(store.read()).toBe(0);
  });

  it("reports storage as unavailable when there is none", () => {
    const store = createPollStore(() => {
      throw new ReferenceError("sessionStorage is not defined");
    }, () => 0);

    expect(store.persistent).toBe(false);
  });
});

describe("autoReloadAllowed", () => {
  it("always reloads when the attempt count persists", () => {
    expect(autoReloadAllowed({ persistent: true, wasReloaded: true })).toBe(true);
  });

  it("without storage, reloads only if this load was not already a reload", () => {
    expect(autoReloadAllowed({ persistent: false, wasReloaded: false })).toBe(true);
    expect(autoReloadAllowed({ persistent: false, wasReloaded: true })).toBe(false);
  });
});

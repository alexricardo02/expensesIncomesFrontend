import { describe, expect, it } from "vitest";
import { MAX_POLL_ATTEMPTS, pollDelay } from "@/lib/backendPolling";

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

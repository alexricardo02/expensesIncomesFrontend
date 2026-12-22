import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://backend.test/api");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("GET /api/backend-status", () => {
  it("checks the liveness probe at the backend origin, never /actuator/health", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ status: "UP" }));

    await GET();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://backend.test/actuator/health/liveness");
  });

  it("reports up when the probe answers UP", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ status: "UP" }));

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ up: true });
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it.each([
    ["a 503", () => Promise.resolve(new Response("", { status: 503 }))],
    ["a DOWN body", () => Promise.resolve(Response.json({ status: "DOWN" }))],
    ["a network error", () => Promise.reject(new TypeError("fetch failed"))],
  ])("reports down on %s", async (_label, answer) => {
    fetchMock.mockImplementationOnce(answer);

    const response = await GET();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ up: false });
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/apiFetch";

const fetchMock = vi.fn();
const assign = vi.fn();

const status = (code: number) => new Response(code === 204 ? null : "{}", { status: code });
const refreshCalls = () => fetchMock.mock.calls.filter(([url]) => url === "/api/users/refresh");

beforeEach(() => {
  fetchMock.mockReset();
  assign.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("window", { location: { assign } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiFetch", () => {
  it("returns the response unchanged when it is not a 401", async () => {
    fetchMock.mockResolvedValueOnce(status(200));

    const res = await apiFetch("/api/categories");

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].credentials).toBe("include");
  });

  it("refreshes the session once and retries the original request after a 401", async () => {
    fetchMock
      .mockResolvedValueOnce(status(401))
      .mockResolvedValueOnce(status(200)) // POST /api/users/refresh
      .mockResolvedValueOnce(status(200));
    const init = { method: "PUT", headers: { "Content-Type": "application/json" }, body: '{"a":1}' };

    const res = await apiFetch("/api/expenses/7", init);

    expect(res.status).toBe(200);
    expect(fetchMock.mock.calls.map(([url, i]) => `${i.method ?? "GET"} ${url}`)).toEqual([
      "PUT /api/expenses/7",
      "POST /api/users/refresh",
      "PUT /api/expenses/7",
    ]);
    expect(fetchMock.mock.calls[2][1]).toMatchObject(init);
  });

  it("shares a single refresh call between parallel 401s", async () => {
    let finishRefresh!: (r: Response) => void;
    fetchMock.mockImplementation((url: string) => {
      if (url === "/api/users/refresh") return new Promise<Response>((resolve) => (finishRefresh = resolve));
      // First attempt of each request fails, the retry succeeds.
      const attempts = fetchMock.mock.calls.filter(([u]) => u === url).length;
      return Promise.resolve(status(attempts === 1 ? 401 : 200));
    });

    const pending = Promise.all([apiFetch("/api/incomes"), apiFetch("/api/expenses"), apiFetch("/api/categories")]);
    await vi.waitFor(() => expect(refreshCalls()).toHaveLength(1));
    finishRefresh(status(200));
    const results = await pending;

    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(refreshCalls()).toHaveLength(1);
  });

  it("does not loop when the retried request is still a 401", async () => {
    fetchMock
      .mockResolvedValueOnce(status(401))
      .mockResolvedValueOnce(status(200)) // refresh
      .mockResolvedValueOnce(status(401));

    const res = await apiFetch("/api/settings");

    expect(res.status).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(refreshCalls()).toHaveLength(1);
  });

  it.each([401, 403])("goes to /login when the refresh answers %i", async (code) => {
    fetchMock.mockResolvedValueOnce(status(401)).mockResolvedValueOnce(status(code));

    const res = await apiFetch("/api/settings");

    expect(res.status).toBe(401);
    expect(assign).toHaveBeenCalledWith("/login");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["a 503", () => Promise.resolve(status(503))],
    ["a 429", () => Promise.resolve(status(429))],
    ["a network error", () => Promise.reject(new TypeError("fetch failed"))],
  ])("answers a JSON 503, not the original 401, when the refresh fails with %s", async (_case, refresh) => {
    fetchMock.mockResolvedValueOnce(status(401)).mockImplementationOnce(refresh);

    const res = await apiFetch("/api/settings");

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: 503, message: "Service temporarily unavailable" });
    expect(assign).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives each parallel request its own 503 when their shared refresh fails", async () => {
    fetchMock.mockImplementation(async (url: string) => status(url === "/api/users/refresh" ? 503 : 401));

    const results = await Promise.all([apiFetch("/api/incomes"), apiFetch("/api/expenses")]);

    expect(await Promise.all(results.map(async (r) => (await r.json()).status))).toEqual([503, 503]);
    expect(refreshCalls()).toHaveLength(1);
  });
});

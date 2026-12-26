import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchWithRetry } from "./serverFetch";

const URL = "http://backend.test/api/summary";
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const status = (code: number) => () => Promise.resolve(new Response(null, { status: code }));

describe("fetchWithRetry", () => {
  it("recovers when the second attempt succeeds", async () => {
    fetchMock.mockImplementationOnce(status(503)).mockResolvedValueOnce(Response.json({ a: 1 }));

    expect(await fetchWithRetry(URL)).toEqual({ ok: true, data: { a: 1 } });
  });

  it.each([502, 503, 504])("reports an outage when the backend keeps answering %i", async (code) => {
    fetchMock.mockImplementation(status(code));

    expect(await fetchWithRetry(URL)).toEqual({ ok: false, unavailable: true, status: code });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reports an outage when the backend cannot be reached", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));

    expect(await fetchWithRetry(URL)).toEqual({ ok: false, unavailable: true, status: null });
  });

  it("does not call a bug in the backend an outage", async () => {
    fetchMock.mockImplementation(status(500));

    expect(await fetchWithRetry(URL)).toEqual({ ok: false, unavailable: false, status: 500 });
  });

  it.each([400, 401])("does not retry a %i", async (code) => {
    fetchMock.mockImplementation(status(code));

    expect(await fetchWithRetry(URL)).toEqual({ ok: false, unavailable: false, status: code });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

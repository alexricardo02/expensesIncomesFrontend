import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAllPages, MAX_PARALLEL_PAGES } from "./fetchAllPages";

const URL_WITH_FILTER = "http://backend.test/api/incomes?categoryId=3";
const PAGE_SIZE = 1000;

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pageOf = (url: string) => Number(new URL(url).searchParams.get("page"));
const rows = (from: number, count: number) => Array.from({ length: count }, (_, i) => ({ incomeId: from + i }));

/** Serves `total` rows the way the backend does. */
function serve(total: number) {
  return (url: string) => {
    const from = pageOf(url) * PAGE_SIZE;
    return Response.json({
      content: rows(from, Math.max(0, Math.min(PAGE_SIZE, total - from))),
      totalElements: total,
      totalPages: Math.ceil(total / PAGE_SIZE),
    });
  };
}

describe("fetchAllPages", () => {
  it("returns every row in order and keeps the filters and options on each request", async () => {
    fetchMock.mockImplementation(async (url: string) => serve(3500)(url));

    const result = await fetchAllPages(URL_WITH_FILTER, { headers: { Authorization: "Bearer token" } });

    expect(result).toEqual({ ok: true, items: rows(0, 3500) });
    expect(fetchMock.mock.calls.map(([url]) => pageOf(url)).sort()).toEqual([0, 1, 2, 3]);
    for (const [url, init] of fetchMock.mock.calls) {
      expect(new URL(url).searchParams.get("categoryId")).toBe("3");
      expect(new URL(url).searchParams.get("size")).toBe("1000");
      expect(init.headers).toEqual({ Authorization: "Bearer token" });
    }
  });

  it.each([0, 1, 1000])("makes a single request for %i rows", async (total) => {
    fetchMock.mockImplementation(async (url: string) => serve(total)(url));

    expect(await fetchAllPages(URL_WITH_FILTER)).toEqual({ ok: true, items: rows(0, total) });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("limits how many pages are requested at once", async () => {
    let active = 0;
    let mostActive = 0;
    fetchMock.mockImplementation(async (url: string) => {
      active += 1;
      mostActive = Math.max(mostActive, active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active -= 1;
      return serve(9000)(url);
    });

    const result = await fetchAllPages(URL_WITH_FILTER);

    expect(result.ok).toBe(true);
    expect(mostActive).toBe(MAX_PARALLEL_PAGES);
  });

  it.each([
    [400, false],
    [503, true],
  ])("fails as a whole when one page answers %i, and stops asking for more", async (status, unavailable) => {
    fetchMock.mockImplementation(async (url: string) =>
      pageOf(url) === 1 ? new Response(null, { status }) : serve(20_000)(url),
    );

    const result = await fetchAllPages(URL_WITH_FILTER);

    expect(result).toMatchObject({ ok: false, unavailable });
    expect(result).not.toHaveProperty("items");
    expect(new Set(fetchMock.mock.calls.map(([url]) => pageOf(url))).size).toBeLessThan(20);
  });

  it("fails when rows repeat between pages, because others are then missing", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      Response.json({ content: rows(pageOf(url) * 999, 1000), totalElements: 2000, totalPages: 2 }),
    );

    expect(await fetchAllPages(URL_WITH_FILTER)).toMatchObject({ ok: false, unavailable: false });
  });

  it("fails when the answer is not a page", async () => {
    fetchMock.mockImplementation(async () => Response.json({ message: "hello" }));

    expect(await fetchAllPages(URL_WITH_FILTER)).toMatchObject({ ok: false, unavailable: false });
  });

  it("gives up when the caller's deadline passes, without retrying", async () => {
    const deadline = new AbortController();
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    );

    const pending = fetchAllPages(URL_WITH_FILTER, { signal: deadline.signal });
    deadline.abort();

    expect(await pending).toMatchObject({ ok: false, unavailable: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

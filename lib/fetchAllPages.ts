import { fetchWithRetry, type FetchFailure, type FetchResult } from "./serverFetch";

/** Largest page the backend allows. */
const PAGE_SIZE = 1000;
export const MAX_PARALLEL_PAGES = 2;

const INVALID_LIST: FetchFailure = { ok: false, unavailable: false, status: null };

/**
 * Loads every page of /incomes or /expenses. It returns the complete list or a
 * failure, never part of the list.
 */
export async function fetchAllPages(
  url: string,
  options: RequestInit = {},
): Promise<{ ok: true; items: any[] } | FetchFailure> {
  const firstFailure = new AbortController();
  const signal = options.signal ? AbortSignal.any([options.signal, firstFailure.signal]) : firstFailure.signal;

  const fetchPage = async (page: number): Promise<FetchResult> => {
    const pageUrl = new URL(url);
    pageUrl.searchParams.set("page", String(page));
    pageUrl.searchParams.set("size", String(PAGE_SIZE));
    const result = await fetchWithRetry(pageUrl.toString(), { ...options, signal });
    return result.ok && !Array.isArray(result.data?.content) ? INVALID_LIST : result;
  };

  const first = await fetchPage(0);
  if (!first.ok) return first;
  const { totalPages, totalElements } = first.data;

  const pages: any[][] = [first.data.content];
  let failure: FetchFailure | null = null;
  let nextPage = 1;
  const worker = async () => {
    while (nextPage < totalPages && !failure) {
      const page = nextPage++;
      const result = await fetchPage(page);
      if (result.ok) {
        pages[page] = result.data.content;
      } else {
        failure ??= result;
        firstFailure.abort();
      }
    }
  };
  await Promise.all(Array.from({ length: MAX_PARALLEL_PAGES }, worker));
  if (failure) return failure;

  // WHY: The backend sorts by date only, so rows of the same day can change places between
  // two requests: one row then arrives twice and another one never does.
  const items = [...new Map(pages.flat().map((item) => [idOf(item), item])).values()];
  if (items.length !== totalElements) {
    console.error(`Incomplete list: got ${items.length} of ${totalElements} rows in ${totalPages} pages`);
    return INVALID_LIST;
  }
  return { ok: true, items };
}

/** Incomes carry `incomeId` and expenses `id`; `expenseId` is accepted too. */
export function idOf(item: any): number {
  return item.incomeId ?? item.expenseId ?? item.id;
}

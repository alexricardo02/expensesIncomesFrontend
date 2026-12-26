import { fetchAllPages } from "./fetchAllPages";
import type { FetchFailure } from "./serverFetch";
import { transactionQuery, transactionType, type Filters } from "./summary";

const NO_TRANSACTIONS = { ok: true as const, items: [] };

/** Every income and expense that matches the filters, or a failure if any of them could not be loaded. */
export async function fetchTransactions(
  baseUrl: string,
  options: RequestInit,
  filters: Filters = {},
): Promise<{ ok: true; incomes: any[]; expenses: any[] } | FetchFailure> {
  const query = transactionQuery(filters);
  const type = transactionType(filters);

  const [incomes, expenses] = await Promise.all([
    type === "EXPENSE" ? NO_TRANSACTIONS : fetchAllPages(`${baseUrl}/incomes?${query}`, options),
    type === "INCOME" ? NO_TRANSACTIONS : fetchAllPages(`${baseUrl}/expenses?${query}`, options),
  ]);
  if (!incomes.ok) return incomes;
  if (!expenses.ok) return expenses;
  return { ok: true, incomes: incomes.items, expenses: expenses.items };
}

export function newestFirst(a: { date: string }, b: { date: string }): number {
  return new Date(b.date).getTime() - new Date(a.date).getTime();
}

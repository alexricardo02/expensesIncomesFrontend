/** Response of GET /api/summary. Amounts are in the user's primary currency. */
export interface Summary {
  primaryCurrency: string;
  totalIncome: number;
  totalExpense: number;
  balance: number;
  incomeByCategory: { category: string; total: number }[];
  expenseByCategory: { category: string; total: number }[];
  expenseByPaymentMethod: { paymentMethod: string; total: number }[];
  /** Ascending; months without transactions are missing. */
  monthly: { month: string; income: number; expense: number }[];
  /** Ascending; days without transactions are missing. */
  daily: DayTotal[];
}

export interface DayTotal {
  date: string;
  income: number;
  expense: number;
}

export interface MonthComparison {
  balanceThisMonth: number;
  /** Percentages; null when last month gives nothing to compare with. */
  balanceChange: number | null;
  expenseChange: number | null;
}

/** Change in percent, or null when the previous value is zero. */
export function percentageChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  // WHY: Dividing by a negative value would flip the sign and show an improvement as a loss.
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function compareMonths(summary: Summary, now: Date): MonthComparison {
  const thisMonth = monthTotals(summary, now.getFullYear(), now.getMonth());
  const lastMonth = monthTotals(summary, now.getFullYear(), now.getMonth() - 1);
  const balanceThisMonth = thisMonth.income - thisMonth.expense;

  return {
    balanceThisMonth,
    balanceChange: percentageChange(balanceThisMonth, lastMonth.income - lastMonth.expense),
    expenseChange: percentageChange(thisMonth.expense, lastMonth.expense),
  };
}

export function runningBalance(daily: DayTotal[]): { date: string; balance: number }[] {
  let balance = 0;
  return daily.map(({ date, income, expense }) => {
    balance += income - expense;
    return { date, balance };
  });
}

export interface Statistics {
  primaryCurrency: string;
  totalIn: number;
  totalOut: number;
  incomesByCategory: Record<string, number>;
  expensesByCategory: Record<string, number>;
  expensesByMethod: Record<string, number>;
  balanceOverTime: { date: string; balance: number }[];
  dailyAverage: number;
}

export function toStatistics(summary: Summary): Statistics {
  return {
    primaryCurrency: summary.primaryCurrency,
    totalIn: summary.totalIncome,
    totalOut: summary.totalExpense,
    incomesByCategory: Object.fromEntries(summary.incomeByCategory.map((c) => [c.category, c.total])),
    expensesByCategory: Object.fromEntries(summary.expenseByCategory.map((c) => [c.category, c.total])),
    expensesByMethod: Object.fromEntries(
      summary.expenseByPaymentMethod.map((m) => [m.paymentMethod.replace("_", " "), m.total]),
    ),
    balanceOverTime: runningBalance(summary.daily),
    dailyAverage: summary.totalExpense / daysCovered(summary.daily),
  };
}

export type Filters = Record<string, string | undefined>;

/** Filters shared by /summary, /incomes and /expenses. */
export function transactionQuery(filters: Filters): URLSearchParams {
  const query = new URLSearchParams();
  for (const name of ["startDate", "endDate", "categoryId", "paymentMethod"]) {
    const value = filters[name];
    if (value) query.set(name, value);
  }
  return query;
}

export function transactionType(filters: Filters): "INCOME" | "EXPENSE" | null {
  return filters.type === "INCOME" || filters.type === "EXPENSE" ? filters.type : null;
}

export function summaryQuery(filters: Filters): URLSearchParams {
  const query = transactionQuery(filters);
  // WHY: The page uses type=ALL for "no filter", but the backend rejects it with a 400.
  const type = transactionType(filters);
  if (type) query.set("type", type);
  return query;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days between the first and the last transaction, at least one. `daily` is in ascending order. */
function daysCovered(daily: DayTotal[]): number {
  if (daily.length === 0) return 1;
  const first = Date.parse(daily[0].date);
  const last = Date.parse(daily[daily.length - 1].date);
  return Math.max(1, Math.ceil((last - first) / DAY_MS));
}

function monthTotals(summary: Summary, year: number, monthIndex: number) {
  const firstDay = new Date(year, monthIndex, 1);
  const key = `${firstDay.getFullYear()}-${String(firstDay.getMonth() + 1).padStart(2, "0")}`;
  return summary.monthly.find(({ month }) => month === key) ?? { income: 0, expense: 0 };
}

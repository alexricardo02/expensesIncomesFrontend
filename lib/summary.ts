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

function monthTotals(summary: Summary, year: number, monthIndex: number) {
  const firstDay = new Date(year, monthIndex, 1);
  const key = `${firstDay.getFullYear()}-${String(firstDay.getMonth() + 1).padStart(2, "0")}`;
  return summary.monthly.find(({ month }) => month === key) ?? { income: 0, expense: 0 };
}

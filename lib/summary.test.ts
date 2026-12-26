import { describe, expect, it } from "vitest";
import { compareMonths, percentageChange, runningBalance, summaryQuery, toStatistics, type Summary } from "./summary";

const emptySummary: Summary = {
  primaryCurrency: "EUR",
  totalIncome: 0,
  totalExpense: 0,
  balance: 0,
  incomeByCategory: [],
  expenseByCategory: [],
  expenseByPaymentMethod: [],
  monthly: [],
  daily: [],
};

describe("percentageChange", () => {
  it("compares with a positive previous value", () => {
    expect(percentageChange(150, 100)).toBe(50);
    expect(percentageChange(50, 100)).toBe(-50);
  });

  it("keeps the direction of the change when the previous value was negative", () => {
    expect(percentageChange(50, -100)).toBe(150);
    expect(percentageChange(-50, -100)).toBe(50);
    expect(percentageChange(-200, -100)).toBe(-100);
  });

  it("has no result when the previous value was zero", () => {
    expect(percentageChange(100, 0)).toBeNull();
    expect(percentageChange(0, 0)).toBeNull();
  });
});

describe("compareMonths", () => {
  const now = new Date(2026, 11, 22);

  it("compares the current month with the previous one", () => {
    const monthly = [
      { month: "2026-11", income: 100, expense: 200 },
      { month: "2026-12", income: 300, expense: 100 },
    ];

    expect(compareMonths({ ...emptySummary, monthly }, now)).toEqual({
      balanceThisMonth: 200,
      balanceChange: 300,
      expenseChange: -50,
    });
  });

  it("finds months by name, not by position", () => {
    const monthly = [
      { month: "2026-10", income: 900, expense: 900 },
      { month: "2026-12", income: 300, expense: 100 },
      { month: "2027-01", income: 1, expense: 1 },
    ];

    // November has no transactions, so there is nothing to compare December with.
    expect(compareMonths({ ...emptySummary, monthly }, now)).toEqual({
      balanceThisMonth: 200,
      balanceChange: null,
      expenseChange: null,
    });
  });

  it("compares January with December of the year before", () => {
    const monthly = [
      { month: "2026-12", income: 100, expense: 50 },
      { month: "2027-01", income: 100, expense: 100 },
    ];

    expect(compareMonths({ ...emptySummary, monthly }, new Date(2027, 0, 31))).toEqual({
      balanceThisMonth: 0,
      balanceChange: -100,
      expenseChange: 100,
    });
  });

  it("is neutral for a user with no data", () => {
    expect(compareMonths(emptySummary, now)).toEqual({
      balanceThisMonth: 0,
      balanceChange: null,
      expenseChange: null,
    });
  });
});

describe("runningBalance", () => {
  it("adds up the net amount of each day", () => {
    const daily = [
      { date: "2026-12-01", income: 100, expense: 0 },
      { date: "2026-12-05", income: 0, expense: 130 },
      { date: "2026-12-06", income: 50, expense: 10 },
    ];

    expect(runningBalance(daily)).toEqual([
      { date: "2026-12-01", balance: 100 },
      { date: "2026-12-05", balance: -30 },
      { date: "2026-12-06", balance: 10 },
    ]);
  });

  it("is empty without transactions", () => {
    expect(runningBalance([])).toEqual([]);
  });
});

describe("toStatistics", () => {
  it("maps the summary to what the charts show", () => {
    const summary: Summary = {
      primaryCurrency: "EUR",
      totalIncome: 1000,
      totalExpense: 300,
      balance: 700,
      incomeByCategory: [{ category: "Salary", total: 1000 }],
      expenseByCategory: [
        { category: "Rent", total: 200 },
        { category: "Food", total: 100 },
      ],
      expenseByPaymentMethod: [
        { paymentMethod: "BANK_TRANSFER", total: 200 },
        { paymentMethod: "CASH", total: 100 },
      ],
      monthly: [{ month: "2026-12", income: 1000, expense: 300 }],
      daily: [
        { date: "2026-12-01", income: 1000, expense: 200 },
        { date: "2026-12-11", income: 0, expense: 100 },
      ],
    };

    expect(toStatistics(summary)).toEqual({
      primaryCurrency: "EUR",
      totalIn: 1000,
      totalOut: 300,
      incomesByCategory: { Salary: 1000 },
      expensesByCategory: { Rent: 200, Food: 100 },
      expensesByMethod: { "BANK TRANSFER": 200, CASH: 100 },
      balanceOverTime: [
        { date: "2026-12-01", balance: 800 },
        { date: "2026-12-11", balance: 700 },
      ],
      dailyAverage: 30,
    });
  });

  it("counts one day when every transaction is on the same date", () => {
    const daily = [{ date: "2026-12-01", income: 0, expense: 80 }];
    expect(toStatistics({ ...emptySummary, totalExpense: 80, daily }).dailyAverage).toBe(80);
  });

  it("is all zeros and empty for a user with no data", () => {
    expect(toStatistics(emptySummary)).toEqual({
      primaryCurrency: "EUR",
      totalIn: 0,
      totalOut: 0,
      incomesByCategory: {},
      expensesByCategory: {},
      expensesByMethod: {},
      balanceOverTime: [],
      dailyAverage: 0,
    });
  });
});

describe("summaryQuery", () => {
  it("passes on every active filter", () => {
    const filters = {
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      categoryId: "3",
      paymentMethod: "CASH",
      type: "EXPENSE",
    };
    expect(Object.fromEntries(summaryQuery(filters))).toEqual(filters);
  });

  it("leaves out empty filters, unknown parameters and the ALL type, which the backend rejects", () => {
    const filters = { startDate: "", endDate: undefined, type: "ALL", foo: "bar" };
    expect(summaryQuery(filters).toString()).toBe("");
  });
});

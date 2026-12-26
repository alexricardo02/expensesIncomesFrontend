// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import Page from "./page";
import StatisticsContent from "./StatisticsContent";

vi.mock("./StatisticsContent", () => ({ default: () => null }));
vi.mock("@/lib/i18n/LanguageContext", () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "auth_token" ? { value: "token" } : undefined) }),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

const summary = {
  primaryCurrency: "EUR",
  totalIncome: 5000,
  totalExpense: 3000,
  balance: 2000,
  incomeByCategory: [{ category: "Salary", total: 5000 }],
  expenseByCategory: [{ category: "Rent", total: 3000 }],
  expenseByPaymentMethod: [{ paymentMethod: "CASH", total: 3000 }],
  monthly: [{ month: "2026-12", income: 5000, expense: 3000 }],
  daily: [
    { date: "2026-12-01", income: 5000, expense: 0 },
    { date: "2026-12-11", income: 0, expense: 3000 },
  ],
};
const income = { incomeId: 1, amount: 10, currency: "USD", date: "2026-12-01", categoryName: "Salary" };
const expense = { id: 1, amount: 20, currency: "USD", date: "2026-12-11", categoryName: "Rent" };
const categories = [{ categoryId: 3, name: "Rent", type: "expense" }];

const page = (content: object[]) => ({ content, totalElements: content.length, totalPages: 1 });
const fetchMock = vi.fn();
let responses: Record<string, (url: string) => Response>;

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://backend.test/api");
  responses = {
    "/api/summary": () => Response.json(summary),
    "/api/incomes": () => Response.json(page([income])),
    "/api/expenses": () => Response.json(page([expense])),
    "/api/categories": () => Response.json(categories),
  };
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => responses[new URL(url).pathname](url));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function statisticsData(params: Record<string, string> = {}) {
  const element = (await Page({ searchParams: params })) as ReactElement<{ data: any }>;
  expect(element.type).toBe(StatisticsContent);
  return element.props.data;
}

const requested = (path: string) =>
  fetchMock.mock.calls.map(([url]) => new URL(url)).filter((url) => url.pathname === `/api${path}`);

describe("statistics page", () => {
  it("takes the aggregates from the summary, not from the listed transactions", async () => {
    const data = await statisticsData();

    expect(data).toMatchObject({
      primaryCurrency: "EUR",
      totalIn: 5000,
      totalOut: 3000,
      expensesByCategory: { Rent: 3000 },
      incomesByCategory: { Salary: 5000 },
      expensesByMethod: { CASH: 3000 },
      dailyAverage: 300,
      categories,
    });
    expect(data.balanceOverTime.at(-1)).toEqual({ date: "2026-12-11", balance: 2000 });
    expect(data.transactions.map((t: any) => t.type)).toEqual(["EXPENSE", "INCOME"]);
  });

  it("asks for the summary with the active filters", async () => {
    await statisticsData({ startDate: "2026-12-01", endDate: "2026-12-31", categoryId: "3", type: "EXPENSE" });

    const [url] = requested("/summary");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      categoryId: "3",
      type: "EXPENSE",
    });
  });

  it("does not send the ALL type, which the backend rejects", async () => {
    const data = await statisticsData({ type: "ALL" });

    expect(requested("/summary")[0].search).toBe("");
    expect(data.transactions).toHaveLength(2);
  });

  it("requests and lists only the filtered type", async () => {
    const data = await statisticsData({ type: "INCOME" });

    expect(data.transactions.map((t: any) => t.type)).toEqual(["INCOME"]);
    expect(requested("/expenses")).toEqual([]);
  });

  it("lists the transactions of every page, with the filters on each request", async () => {
    responses["/api/incomes"] = incomePages(200);

    const data = await statisticsData({ categoryId: "3" });

    expect(data.transactions).toHaveLength(1502);
    expect(requested("/incomes").map((url) => url.searchParams.get("categoryId"))).toEqual(["3", "3"]);
  });

  it("shows an error instead of a partial list when one page fails", async () => {
    responses["/api/incomes"] = incomePages(400);

    render(await Page({ searchParams: {} }));

    expect(screen.getByRole("alert").textContent).toContain("errors.loadFailed");
  });

  it.each(["/api/summary", "/api/expenses", "/api/categories"])("shows the outage when %s is unavailable", async (path) => {
    responses[path] = () => new Response(null, { status: 503 });

    render(await Page({ searchParams: {} }));

    expect(screen.getByText("unavailable.title")).toBeTruthy();
  });
});

/** 1501 incomes on two pages; the second page answers with `secondStatus`. */
function incomePages(secondStatus: number) {
  return (url: string) => {
    const second = new URL(url).searchParams.get("page") === "1";
    if (second && secondStatus !== 200) return new Response(null, { status: secondStatus });
    const content = Array.from({ length: second ? 501 : 1000 }, (_, i) => ({ ...income, incomeId: (second ? 1000 : 0) + i }));
    return Response.json({ content, totalElements: 1501, totalPages: 2 });
  };
}

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { redirect } from "next/navigation";
import Home from "./page";

const lineChart = vi.hoisted(() => vi.fn(() => null));
vi.mock("react-chartjs-2", () => ({ Line: lineChart }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "auth_token" ? { value: "token" } : undefined) }),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/i18n/LanguageContext", () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/theme/ThemeContext", () => ({ useTheme: () => ({ theme: "light", toggleTheme: vi.fn() }) }));

const BACKEND = "http://backend.test/api";

const summary = {
  primaryCurrency: "EUR",
  totalIncome: 900,
  totalExpense: 400,
  balance: 500,
  incomeByCategory: [],
  expenseByCategory: [],
  expenseByPaymentMethod: [],
  monthly: [
    { month: "2026-11", income: 100, expense: 200 },
    { month: "2026-12", income: 800, expense: 200 },
  ],
  daily: [
    { date: "2026-11-10", income: 100, expense: 200 },
    { date: "2026-12-10", income: 800, expense: 200 },
  ],
};

const page = (content: object[]) => ({ content, totalElements: content.length, totalPages: 1 });
const incomes = Array.from({ length: 10 }, (_, i) => ({
  incomeId: i, amount: 1, currency: "USD", date: "2026-12-01", categoryName: `Income ${i}`,
}));
const expenses = [{ id: 1, amount: 99, currency: "USD", date: "2026-12-10", categoryName: "Rent" }];

const fetchMock = vi.fn();
let responses: Record<string, () => Response>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 22) });
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", BACKEND);
  responses = {
    "/summary": () => Response.json(summary),
    "/incomes": () => Response.json(page(incomes)),
    "/expenses": () => Response.json(page(expenses)),
  };
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => responses[new URL(url).pathname.replace("/api", "")]());
  vi.stubGlobal("fetch", fetchMock);
  lineChart.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("dashboard", () => {
  it("shows the server's totals, not the sum of the listed transactions", async () => {
    render(await Home());

    expect(screen.getByText("€900", { normalizer: compact })).toBeTruthy();
    expect(screen.getByText("€400", { normalizer: compact })).toBeTruthy();
    expect(screen.getByText("€500", { normalizer: compact })).toBeTruthy();
    // -100 in November, 600 in December: better, even though last month was negative.
    expect(screen.getByText(/\+700\.0%/)).toBeTruthy();
  });

  it("asks only for the most recent transactions and lists the newest ten", async () => {
    render(await Home());

    const urls = fetchMock.mock.calls.map(([url]) => url).sort();
    expect(urls).toEqual([`${BACKEND}/expenses?size=10`, `${BACKEND}/incomes?size=10`, `${BACKEND}/summary`]);
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(10);
    expect(rows[0].textContent).toContain("Rent");
  });

  it("draws the balance from the daily totals, ending at the current balance", async () => {
    render(await Home());

    const [{ data }] = lineChart.mock.calls[0] as unknown as [{ data: { labels: string[]; datasets: { data: number[] }[] } }];
    expect(data.labels).toEqual(["2026-11-10", "2026-12-10"]);
    expect(data.datasets[0].data).toEqual([-100, 500]);
  });

  it("shows no percentage when there is no previous month", async () => {
    responses["/summary"] = () => Response.json({ ...summary, monthly: [summary.monthly[1]] });

    render(await Home());

    expect(screen.queryByText(/%/)).toBeNull();
    expect(screen.getAllByText(/— dashboard\.kpis\.vsLastMonth/)).toHaveLength(2);
  });

  it.each(["/summary", "/incomes", "/expenses"])("shows the outage, not a balance of 0, when %s is unavailable", async (path) => {
    responses[path] = () => new Response(null, { status: 503 });

    render(await Home());

    expect(screen.getByText("unavailable.title")).toBeTruthy();
    expect(screen.queryByText("dashboard.kpis.totalBalance")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it.each(["/summary", "/incomes", "/expenses"])("shows an error, not empty data, when %s is rejected", async (path) => {
    responses[path] = () => new Response(null, { status: 400 });

    render(await Home());

    expect(screen.getByRole("alert").textContent).toContain("errors.loadFailed");
    expect(screen.queryByText("dashboard.kpis.totalBalance")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("sends the user to log in when the session was revoked", async () => {
    responses["/summary"] = () => new Response(null, { status: 401 });

    render(await Home());

    expect(redirect).toHaveBeenCalledWith("/login");
  });
});

/** "900 €" and "€900" are the same amount in different locales. */
function compact(text: string): string {
  const amount = text.replace(/\s/g, "");
  return amount.endsWith("€") ? `€${amount.slice(0, -1)}` : amount;
}

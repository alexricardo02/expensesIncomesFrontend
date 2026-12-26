// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import EditTransactionsPage from "./page";

const table = vi.hoisted(() => vi.fn((_props: { initialTransactions: any[] }) => null));
vi.mock("../components/TransactionTable", () => ({ default: table }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "auth_token" ? { value: "token" } : undefined) }),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/i18n/LanguageContext", () => ({ useLanguage: () => ({ t: (key: string) => key }) }));

const fetchMock = vi.fn();
let failingPage: { page: number; status: number } | null;

/** 1500 incomes on two pages and one expense. */
function backend(url: string): Response {
  const { pathname, searchParams } = new URL(url);
  const page = Number(searchParams.get("page"));
  if (pathname === "/api/expenses") {
    const content = [{ id: 1, amount: 5, date: "2026-12-20", categoryName: "Food" }];
    return Response.json({ content, totalElements: 1, totalPages: 1 });
  }
  if (failingPage?.page === page) return new Response(null, { status: failingPage.status });
  const content = Array.from({ length: page === 0 ? 1000 : 500 }, (_, i) => ({
    incomeId: page * 1000 + i, amount: 1, date: "2026-12-01", categoryName: "Salary",
  }));
  return Response.json({ content, totalElements: 1500, totalPages: 2 });
}

beforeEach(() => {
  failingPage = null;
  table.mockClear();
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://backend.test/api");
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => backend(url));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("edit transactions page", () => {
  it("lists the transactions of every page", async () => {
    render(await EditTransactionsPage());

    const { initialTransactions } = table.mock.calls[0][0];
    expect(initialTransactions).toHaveLength(1501);
    expect(initialTransactions[0]).toMatchObject({ kind: "expense", displayId: "ex-1", typeName: "Food" });
    expect(new Set(initialTransactions.map((t) => t.displayId)).size).toBe(1501);
  });

  it("shows an error instead of a partial list when one page is rejected", async () => {
    failingPage = { page: 1, status: 400 };

    render(await EditTransactionsPage());

    expect(table).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("errors.loadFailed");
    expect(screen.getByRole("button", { name: /unavailable\.retry/ })).toBeTruthy();
  });

  it("shows the outage when one page is unavailable", async () => {
    failingPage = { page: 1, status: 503 };

    render(await EditTransactionsPage());

    expect(table).not.toHaveBeenCalled();
    expect(screen.getByText("unavailable.title")).toBeTruthy();
  });

  it("only asks the backend for transactions", async () => {
    render(await EditTransactionsPage());

    const paths = new Set(fetchMock.mock.calls.map(([url]) => new URL(url).pathname));
    expect([...paths].sort()).toEqual(["/api/expenses", "/api/incomes"]);
  });
});

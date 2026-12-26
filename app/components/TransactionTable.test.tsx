// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import TransactionTable from "./TransactionTable";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/i18n/LanguageContext", () => ({ useLanguage: () => ({ t: (key: string) => key }) }));

const categories = [
  { categoryId: 3, name: "Food", type: "expense" },
  { categoryId: 4, name: "Rent", type: "expense" },
];

const row = {
  id: 7,
  kind: "expense",
  displayId: "ex-7",
  amount: 10,
  currency: "USD",
  date: "2026-11-30",
  description: "old",
  typeName: "Food",
  type: "Food",
  categoryName: "Food",
  paymentMethod: "CASH",
  amountPrimaryCurrency: 10,
  primaryCurrency: "USD",
};

const saved = {
  id: 7,
  amount: 50,
  currency: "EUR",
  date: "2026-12-01",
  description: "new",
  categoryName: "Rent",
  paymentMethod: "BANK_TRANSFER",
  amountPrimaryCurrency: 55.5,
  primaryCurrency: "USD",
};

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (url === "/api/categories") return Promise.resolve(Response.json(categories));
    if (url === "/api/expenses/7" && init?.method === "PUT") return Promise.resolve(Response.json(saved));
    return Promise.resolve(new Response("{}", { status: 404 }));
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("alert", vi.fn());
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
  // auth_token and refresh_token are HttpOnly: JavaScript can never read them.
  expect(document.cookie).not.toContain("auth_token");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TransactionTable editing", () => {
  it("loads categories and saves an edit without a readable auth_token", async () => {
    render(<TransactionTable initialTransactions={[row]} />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/categories", expect.anything()));

    fireEvent.click(screen.getByRole("button", { name: "transactions.table.edit: Food" }));
    const form = screen.getByRole("button", { name: /transactions.table.saveChanges/ }).closest("form")!;
    const field = (label: string) => within(form).getByLabelText(label, { exact: false });

    await waitFor(() => expect(within(form).getByRole("option", { name: "Rent" })).toBeTruthy());
    fireEvent.change(field("common.amount"), { target: { value: "50" } });
    fireEvent.change(field("transactions.table.currency"), { target: { value: "EUR" } });
    fireEvent.change(field("transactions.table.paymentMethod"), { target: { value: "BANK_TRANSFER" } });
    fireEvent.change(field("transactions.table.category"), { target: { value: "4" } });
    fireEvent.change(field("transactions.table.date"), { target: { value: "2026-12-01" } });
    fireEvent.change(field("common.description"), { target: { value: "new" } });
    fireEvent.submit(form);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/expenses/7", expect.objectContaining({ method: "PUT" })),
    );
    expect(window.alert).not.toHaveBeenCalled();

    const put = fetchMock.mock.calls.find(([url, init]) => url === "/api/expenses/7" && init?.method === "PUT")!;
    expect(JSON.parse(put[1].body)).toEqual({
      amount: 50,
      currency: "EUR",
      date: "2026-12-01",
      description: "new",
      categoryId: 4,
      paymentMethod: "BANK_TRANSFER",
    });

    // The row shows the server's converted amount and category, not the stale values.
    const table = screen.getByRole("table");
    await waitFor(() => expect(within(table).getByText(/55\.50/)).toBeTruthy());
    expect(within(table).getByText("Rent")).toBeTruthy();
    expect(within(table).getByText("2026-12-01")).toBeTruthy();
    expect(within(table).queryByText(/10\.00/)).toBeNull();
  });

  it("shows the outage message when saving gets a 503 without JSON", async () => {
    render(<TransactionTable initialTransactions={[row]} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/categories", expect.anything()));
    fetchMock.mockResolvedValue(new Response("<html></html>", { status: 503 }));

    fireEvent.click(screen.getByRole("button", { name: "transactions.table.edit: Food" }));
    fireEvent.submit(screen.getByRole("button", { name: /transactions.table.saveChanges/ }).closest("form")!);

    expect(await screen.findByText(/errors\.serviceUnavailable/)).toBeTruthy();
  });

  describe("amount", () => {
    async function saveWithAmount(amount: string) {
      render(<TransactionTable initialTransactions={[row]} />);
      await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/categories", expect.anything()));
      fireEvent.click(screen.getByRole("button", { name: "transactions.table.edit: Food" }));
      const form = screen.getByRole("button", { name: /transactions.table.saveChanges/ }).closest("form")!;
      const input = within(form).getByLabelText("common.amount", { exact: false }) as HTMLInputElement;
      fireEvent.change(input, { target: { value: amount } });
      expect(input.validity.valid).toBe(true);
      fireEvent.submit(form);
      return input;
    }
    const puts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT");

    it("removes a float artifact before sending", async () => {
      await saveWithAmount("0.30000000000000004");

      await waitFor(() => expect(puts()).toHaveLength(1));
      expect(JSON.parse(puts()[0][1].body).amount).toBe(0.3);
    });

    it("marks the field, and sends nothing, when it has more than 4 decimals", async () => {
      const input = await saveWithAmount("1.23456");

      expect((await screen.findByRole("alert")).textContent).toBe("common.tooManyDecimals");
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(puts()).toHaveLength(0);
    });
  });
});

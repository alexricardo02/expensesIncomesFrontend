// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import toast from "react-hot-toast";
import NewTransactionPage from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
// Like the real context, `t` is the same function on every render.
vi.mock("@/lib/i18n/LanguageContext", () => {
  const t = (key: string) => key;
  return { useLanguage: () => ({ t }) };
});

const fetchMock = vi.fn();
let postStatuses: number[] = [];

const posts = () => fetchMock.mock.calls.filter(([url, init]) => url === "/api/expenses" && init?.method === "POST");
const keyOf = (call: unknown[]) => new Headers((call[1] as RequestInit).headers).get("Idempotency-Key");

beforeEach(() => {
  postStatuses = [];
  fetchMock.mockReset();
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    if (url === "/api/categories") {
      return Promise.resolve(Response.json([{ categoryId: 3, name: "Food", type: "expense" }]));
    }
    if (url === "/api/expenses" && init?.method === "POST") {
      const status = postStatuses.shift() ?? 201;
      return Promise.resolve(Response.json({ message: "x" }, { status }));
    }
    return Promise.resolve(new Response("{}", { status: 404 }));
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
});

afterEach(() => {
  cleanup();
  toast.remove(); // Toasts live outside React, so they would show up in the next test.
  vi.unstubAllGlobals();
});

async function fillForm(amount: string) {
  await waitFor(() => expect(screen.getByRole("option", { name: "Food" })).toBeTruthy());
  fireEvent.change(screen.getByLabelText("common.amount", { exact: false }), { target: { value: amount } });
  fireEvent.change(screen.getByLabelText("common.category", { exact: false }), { target: { value: "3" } });
}

async function submit(expectedPosts: number) {
  fireEvent.click(screen.getByRole("button", { name: /common\.save/ }));
  await waitFor(() => expect(posts()).toHaveLength(expectedPosts));
}

describe("new transaction Idempotency-Key", () => {
  it("sends the key, reuses it for an identical retry and changes it when the form changes", async () => {
    postStatuses = [503, 503];
    render(<NewTransactionPage />);
    await fillForm("12.5");

    await submit(1);
    await submit(2);
    fireEvent.change(screen.getByLabelText("common.amount", { exact: false }), { target: { value: "13" } });
    await submit(3);

    const [first, retry, changed] = posts().map(keyOf);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(retry).toBe(first);
    expect(changed).not.toBe(first);
  });

  it("uses a new key after a successful save", async () => {
    postStatuses = [201, 201];
    render(<NewTransactionPage />);
    await fillForm("12.5");

    await submit(1);
    await submit(2);

    const [first, second] = posts().map(keyOf);
    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    expect(second).not.toBe(first);
  });
});

describe("new transaction during an outage", () => {
  it("shows the outage message and not the server's text", async () => {
    postStatuses = [503];
    render(<NewTransactionPage />);
    await fillForm("12.5");

    await submit(1);

    expect(await screen.findByText(/errors\.serviceUnavailable/)).toBeTruthy();
  });
});

describe("new transaction amount", () => {
  const amountInput = () => screen.getByLabelText("common.amount", { exact: false }) as HTMLInputElement;

  it("removes a float artifact before sending", async () => {
    render(<NewTransactionPage />);
    await fillForm("0.30000000000000004");

    await submit(1);

    expect(JSON.parse(posts()[0][1].body).amount).toBe(0.3);
  });

  it("lets the browser accept 4 decimals and sends them", async () => {
    render(<NewTransactionPage />);
    await fillForm("12.3456");
    expect(amountInput().validity.valid).toBe(true);

    await submit(1);

    expect(JSON.parse(posts()[0][1].body).amount).toBe(12.3456);
  });

  it("marks the field, and sends nothing, when it has more than 4 decimals", async () => {
    render(<NewTransactionPage />);
    await fillForm("1.23456");

    fireEvent.click(screen.getByRole("button", { name: /common\.save/ }));

    expect((await screen.findByRole("alert")).textContent).toBe("common.tooManyDecimals");
    expect(amountInput().getAttribute("aria-invalid")).toBe("true");
    expect(posts()).toHaveLength(0);

    fireEvent.change(amountInput(), { target: { value: "1.2345" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

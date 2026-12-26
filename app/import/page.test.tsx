// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import toast from "react-hot-toast";
import ImportPage from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/i18n/LanguageContext", () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key);
  return { useLanguage: () => ({ t }) };
});

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (_url: string, init: RequestInit) =>
    Response.json({ imported: JSON.parse(init.body as string).length, skipped: 0, errors: [] }),
  );
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn() }));
});
afterEach(() => {
  cleanup();
  toast.remove();
  vi.unstubAllGlobals();
});

async function importCsv(csv: string, columns: Record<string, string>, separate = false) {
  const { container } = render(<ImportPage />);
  const file = new File([csv], "bank.csv", { type: "text/csv" });
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  const importButton = await screen.findByRole("button", { name: /import\.importButton/ });
  if (separate) {
    fireEvent.change(screen.getByRole("option", { name: "import.separate" }).closest("select")!, {
      target: { value: "separate" },
    });
  }
  for (const [field, header] of Object.entries(columns)) {
    fireEvent.change(container.querySelector(`#map-${field}`)!, { target: { value: header } });
  }
  fireEvent.click(importButton);
}

const sentRows = () => JSON.parse(fetchMock.mock.calls[0][1].body);

describe("import amounts", () => {
  it("sends decimal points and float artifacts correctly", async () => {
    await importCsv("Date;Amount\n2026-12-01;12.50\n2026-12-02;-0.30000000000000004\n2026-12-03;1.234,56\n", {
      date: "Date",
      amount: "Amount",
    });

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(sentRows().map((r: any) => [r.kind, r.amount])).toEqual([
      ["income", 12.5],
      ["expense", 0.3],
      ["income", 1234.56],
    ]);
  });

  it("names the row with more than 4 decimals and does not send it", async () => {
    await importCsv("Date;Amount\n2026-12-01;12.50\n2026-12-02;1.23456\n", { date: "Date", amount: "Amount" });

    expect(await screen.findByText('import.rowTooManyDecimals {"row":2}')).toBeTruthy();
    expect(sentRows().map((r: any) => r.amount)).toEqual([12.5]);
  });

  it("names the row when the amount is in the charges or the credits column", async () => {
    await importCsv(
      "Date;Out;In\n2026-12-01;1,23456;\n2026-12-02;;2,34567\n2026-12-03;3,50;\n",
      { date: "Date", chargeCol: "Out", creditCol: "In" },
      true,
    );

    expect(await screen.findByText('import.rowTooManyDecimals {"row":1}')).toBeTruthy();
    expect(screen.getByText('import.rowTooManyDecimals {"row":2}')).toBeTruthy();
    expect(sentRows().map((r: any) => [r.kind, r.amount])).toEqual([["expense", 3.5]]);
  });

  it("names the rows even when none of them can be imported", async () => {
    await importCsv("Date;Amount\n2026-12-01;1.23456\n", { date: "Date", amount: "Amount" });

    expect(await screen.findByText('import.rowTooManyDecimals {"row":1}')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not read the amount from a column without a name when none is selected", async () => {
    await importCsv("Date;\n2026-12-01;99\n", { date: "Date" });

    expect(await screen.findByText("Row 1: invalid amount")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

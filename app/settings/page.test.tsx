// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import toast from "react-hot-toast";
import SettingsPage from "./page";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("@/lib/i18n/LanguageContext", () => {
  const t = (key: string) => key;
  return { useLanguage: () => ({ t, locale: "en", setLocale: vi.fn() }) };
});

const fetchMock = vi.fn();
let deleteAnswer: () => Response;
let refreshAnswer: () => Promise<Response>;

beforeEach(() => {
  push.mockReset();
  refreshAnswer = async () => new Response(null, { status: 200 });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => {
    if (url === "/api/users/me") return deleteAnswer();
    if (url === "/api/users/refresh") return refreshAnswer();
    return Response.json({ primaryCurrency: "EUR" });
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("matchMedia", () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn() }));
});

afterEach(() => {
  cleanup();
  toast.remove();
  vi.unstubAllGlobals();
});

async function deleteAccount() {
  render(<SettingsPage />);
  fireEvent.click(await screen.findByRole("button", { name: "settings.deleteButton" }));
  fireEvent.click(screen.getByRole("button", { name: "settings.continueLabel" }));
  fireEvent.change(screen.getByPlaceholderText("••••••••"), { target: { value: "Str0ng!Password" } });
  fireEvent.click(screen.getByRole("button", { name: "settings.deleteAccountLabel" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/users/me", expect.anything()));
}

describe("deleting the account", () => {
  it.each([
    ["a 503", async () => new Response(null, { status: 503 })],
    ["a 429", async () => new Response(null, { status: 429 })],
    ["a network error", () => Promise.reject(new TypeError("fetch failed"))],
  ])("reports an outage, not a wrong password, when the session refresh fails with %s", async (_case, refresh) => {
    deleteAnswer = () => new Response(null, { status: 401 });
    refreshAnswer = refresh;

    await deleteAccount();

    expect(await screen.findByText("errors.serviceUnavailable")).toBeTruthy();
    expect(screen.queryByText(/Incorrect password/)).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });

  it("does not guess that the password was wrong when the server gives no reason", async () => {
    deleteAnswer = () => new Response("<html></html>", { status: 500 });

    await deleteAccount();

    expect(await screen.findByText("Could not delete account")).toBeTruthy();
    expect(screen.queryByText(/Incorrect password/)).toBeNull();
  });

  it("says that the password was wrong when the server says so", async () => {
    deleteAnswer = () => Response.json({ message: "Incorrect password" }, { status: 401 });

    await deleteAccount();

    expect(await screen.findByText("Incorrect password")).toBeTruthy();
  });
});

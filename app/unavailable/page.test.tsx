// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import UnavailablePage from "./page";
import { MAX_POLL_ATTEMPTS } from "@/lib/backendPolling";

vi.mock("@/lib/i18n/LanguageContext", () => ({ useLanguage: () => ({ t: (key: string) => key }) }));

const fetchMock = vi.fn();

beforeEach(() => {
  sessionStorage.clear();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(Response.json({ up: false }, { status: 503 }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("/unavailable page", () => {
  it("shows the retry button right away when earlier reloads already used every attempt", async () => {
    sessionStorage.setItem("backend-poll", JSON.stringify({ attempt: MAX_POLL_ATTEMPTS, at: Date.now() }));

    render(<UnavailablePage />);

    expect(await screen.findByRole("button", { name: /unavailable.retry/ })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("starts polling again from zero when the user presses retry", async () => {
    sessionStorage.setItem("backend-poll", JSON.stringify({ attempt: MAX_POLL_ATTEMPTS, at: Date.now() }));
    render(<UnavailablePage />);

    fireEvent.click(await screen.findByRole("button", { name: /unavailable.retry/ }));

    expect(sessionStorage.getItem("backend-poll")).toBeNull();
    expect(screen.queryByRole("button", { name: /unavailable.retry/ })).toBeNull();
    expect(screen.getByText(/unavailable.checking/)).toBeTruthy();
  });

  it("polls normally on a first visit", () => {
    render(<UnavailablePage />);

    expect(screen.getByText(/unavailable.checking/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /unavailable.retry/ })).toBeNull();
  });
});

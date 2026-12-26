// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import LoginPage from "./login/page";
import RegisterPage from "./register/page";
import ForgotPasswordPage from "./forgot-password/page";
import ResetPasswordPage from "./reset-password/page";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams("token=reset-token"),
}));
vi.mock("@/lib/i18n/LanguageContext", () => ({ useLanguage: () => ({ t: (key: string) => key }) }));

const fetchMock = vi.fn();
beforeEach(() => {
  push.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const PASSWORD = "Str0ng!Password";

function fillAndSubmit(Page: () => React.ReactNode) {
  const { container } = render(<Page />);
  container.querySelectorAll("input").forEach((input) => {
    if (input.type === "checkbox") fireEvent.click(input);
    else {
      const value = input.type === "email" ? "user@example.com" : input.id.includes("password") ? PASSWORD : "user";
      fireEvent.change(input, { target: { value } });
    }
  });
  fireEvent.submit(container.querySelector("form")!);
}

describe.each([
  ["login", LoginPage],
  ["register", RegisterPage],
  ["forgot-password", ForgotPasswordPage],
  ["reset-password", ResetPasswordPage],
])("%s when the request fails", (_name, Page) => {
  it.each([
    ["a JSON 503", () => Response.json({ message: "Redis is down" }, { status: 503 })],
    ["an HTML 504", () => new Response("<html>Gateway timeout</html>", { status: 504 })],
  ])("shows the generic message for %s", async (_case, response) => {
    fetchMock.mockResolvedValue(response());

    fillAndSubmit(Page);

    expect(await screen.findByText("errors.serviceUnavailable")).toBeTruthy();
    expect(screen.queryByText(/Redis/)).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });

  it("shows the generic message when the request itself fails", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    fillAndSubmit(Page);

    expect(await screen.findByText("errors.serviceUnavailable")).toBeTruthy();
  });

  it("says that there were too many attempts for a 429", async () => {
    const body = { error: "Too many requests. Please slow down.", retryAfterSeconds: 42 };
    fetchMock.mockResolvedValue(Response.json(body, { status: 429 }));

    fillAndSubmit(Page);

    expect(await screen.findByText("errors.tooManyAttempts")).toBeTruthy();
    expect(screen.queryByText(/invalidCredentials/)).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });

  it("still shows the reason of other errors", async () => {
    fetchMock.mockResolvedValue(Response.json({ message: "The backend's reason" }, { status: 400 }));

    fillAndSubmit(Page);

    expect(await screen.findByText("The backend's reason")).toBeTruthy();
  });
});

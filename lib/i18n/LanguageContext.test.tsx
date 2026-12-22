// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import Cookies from "js-cookie";
import { LanguageProvider, useLanguage } from "@/lib/i18n/LanguageContext";
import LoginLayout from "@/app/login/layout";
import RegisterLayout from "@/app/register/layout";
import ForgotPasswordLayout from "@/app/forgot-password/layout";
import ResetPasswordLayout from "@/app/reset-password/layout";
import LoginPage from "@/app/login/page";
import SettingsPage from "@/app/settings/page";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

function Probe() {
  const { locale, t } = useLanguage();
  return (
    <p data-testid="probe">
      {locale}:{t("common.save")}
    </p>
  );
}

const probe = () => screen.getByTestId("probe").textContent;

function clearLocaleCookie() {
  document.cookie = "locale=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
}

beforeEach(() => {
  clearLocaleCookie();
  refresh.mockReset();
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
  clearLocaleCookie();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("LanguageProvider", () => {
  it("defaults to English without a locale cookie, whatever the browser language", () => {
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["es-ES", "de-DE"]);
    vi.spyOn(navigator, "language", "get").mockReturnValue("es-ES");

    render(
      <LanguageProvider>
        <Probe />
      </LanguageProvider>,
    );

    expect(probe()).toBe("en:Save");
  });

  it("uses the locale cookie when there is one", () => {
    document.cookie = "locale=de; path=/";

    render(
      <LanguageProvider>
        <Probe />
      </LanguageProvider>,
    );

    expect(probe()).toBe("de:Speichern");
  });

  it("persists a language change in a long-lived cookie", () => {
    const set = vi.spyOn(Cookies, "set");
    function Changer() {
      const { setLocale } = useLanguage();
      return <button onClick={() => setLocale("es")}>to-es</button>;
    }

    render(
      <LanguageProvider initialLocale="en">
        <Changer />
        <Probe />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "to-es" }));

    expect(probe()).toBe("es:Guardar");
    expect(set).toHaveBeenCalledWith("locale", "es", expect.objectContaining({ expires: 365, path: "/" }));
  });
});

describe("auth pages", () => {
  it.each([
    ["login", LoginLayout],
    ["register", RegisterLayout],
    ["forgot-password", ForgotPasswordLayout],
    ["reset-password", ResetPasswordLayout],
  ])("/%s is always in English, even with a Spanish cookie", (_route, Layout) => {
    const set = vi.spyOn(Cookies, "set");

    render(
      <LanguageProvider initialLocale="es">
        <Layout>
          <Probe />
        </Layout>
      </LanguageProvider>,
    );

    expect(probe()).toBe("en:Save");
    expect(set).not.toHaveBeenCalled();
  });

  it("renders the login page and its footer in English with a German cookie", () => {
    render(
      <LanguageProvider initialLocale="de">
        <LoginLayout>
          <LoginPage />
        </LoginLayout>
      </LanguageProvider>,
    );

    expect(screen.getByRole("heading", { name: "Login" })).toBeTruthy();
    expect(screen.queryByText("Einloggen")).toBeNull();
    expect(screen.getByText("Impressum")).toBeTruthy();
  });
});

describe("settings language picker", () => {
  it("only ever writes a persistent locale cookie", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(Response.json({ primaryCurrency: "USD" }))));
    const set = vi.spyOn(Cookies, "set");

    render(
      <LanguageProvider initialLocale="en">
        <SettingsPage />
      </LanguageProvider>,
    );
    await waitFor(() => expect(screen.getByRole("button", { name: /Español/ })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Español/ }));

    const localeWrites = set.mock.calls.filter(([name]) => name === "locale");
    expect(localeWrites.length).toBeGreaterThan(0);
    for (const [, , options] of localeWrites) expect(options).toMatchObject({ expires: 365 });
  });
});

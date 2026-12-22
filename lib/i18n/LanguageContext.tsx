"use client";
import React, { createContext, useContext, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Cookies from "js-cookie";
import { Locale, getTranslation } from "./translations";

const SUPPORTED: Locale[] = ["en", "es", "de"];
const COOKIE_NAME = "locale";

interface LanguageContextValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (path: string, params?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children, initialLocale }: { children: React.ReactNode; initialLocale?: Locale }) {
  const router = useRouter();
  const [prevInitialLocale, setPrevInitialLocale] = useState(initialLocale);
  const [locale, setLocaleState] = useState<Locale>(() => {
    if (initialLocale) return initialLocale;
    if (typeof window === "undefined") return "en";

    // WHY: Without a saved choice the app is in English. The language only
    // changes from Settings, never from the browser language.
    const saved = Cookies.get(COOKIE_NAME) as Locale | undefined;
    return saved && SUPPORTED.includes(saved) ? saved : "en";
  });

  if (initialLocale && initialLocale !== prevInitialLocale && SUPPORTED.includes(initialLocale)) {
    setPrevInitialLocale(initialLocale);
    setLocaleState(initialLocale);
  }

  const setLocale = useCallback((l: Locale) => {
    if (!SUPPORTED.includes(l)) return;
    setLocaleState(l);
    Cookies.set(COOKIE_NAME, l, { expires: 365, path: "/", sameSite: "lax" });
    router.refresh();
  }, [router]);

  const t = useCallback((path: string, params?: Record<string, string | number>): string => {
    const translated = getTranslation(path, locale, params);
    return typeof translated === "string" ? translated : String(translated);
  }, [locale]);

  return (
    <LanguageContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

/**
 * Pins its subtree to one language, whatever the locale cookie says, and never
 * writes the cookie. Used by the auth pages, which are always in English.
 */
export function FixedLanguageProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const t = useCallback((path: string, params?: Record<string, string | number>): string => {
    const translated = getTranslation(path, locale, params);
    return typeof translated === "string" ? translated : String(translated);
  }, [locale]);
  const setLocale = useCallback(() => {}, []);

  return (
    <LanguageContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used within LanguageProvider");
  return ctx;
}
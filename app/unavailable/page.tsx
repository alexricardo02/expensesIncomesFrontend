"use client";

import { useEffect, useState } from "react";
import { Loader2, RefreshCw, ServerCog } from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { autoReloadAllowed, createPollStore, pollUntilUp } from "@/lib/backendPolling";

/**
 * Shown by the middleware (as a rewrite, so the address bar keeps the original
 * URL) when the session could not be refreshed because the backend is down or
 * still starting. The session cookies are untouched.
 */
export default function UnavailablePage() {
  const { t } = useLanguage();
  const [gaveUp, setGaveUp] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const store = createPollStore(() => window.sessionStorage);
    // After the retry button the user asked for it, so one reload is always allowed.
    const autoReload = round > 0 || autoReloadAllowed({ persistent: store.persistent, wasReloaded: loadedByReload() });

    pollUntilUp({
      store,
      autoReload,
      wait: (ms) => new Promise((resolve) => (timer = setTimeout(resolve, ms))),
      isUp: async () => (await fetch("/api/backend-status", { cache: "no-store" })).ok,
      isCancelled: () => cancelled,
    }).then((outcome) => {
      if (outcome === "reload") backToOriginalPage();
      else if (outcome === "gave-up") setGaveUp(true);
    });

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [round]);

  const retry = () => {
    createPollStore(() => window.sessionStorage).clear();
    setGaveUp(false);
    setRound((r) => r + 1);
  };

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-100 dark:border-slate-800 p-8 text-center">
        <div className="mx-auto flex items-center justify-center h-16 w-16 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 mb-4">
          <ServerCog size={32} />
        </div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50 mb-2">{t("unavailable.title")}</h1>
        <p className="text-slate-500 dark:text-slate-400 mb-6">{t("unavailable.description")}</p>

        <div role="status" aria-live="polite">
          {gaveUp ? (
            <div className="space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-300">{t("unavailable.gaveUp")}</p>
              <button
                type="button"
                onClick={retry}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl transition-colors cursor-pointer"
              >
                <RefreshCw size={18} /> {t("unavailable.retry")}
              </button>
            </div>
          ) : (
            <p className="inline-flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 size={16} className="animate-spin" /> {t("unavailable.checking")}
            </p>
          )}
        </div>
      </div>
    </main>
  );
}

function loadedByReload(): boolean {
  try {
    const [entry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    return entry?.type === "reload";
  } catch {
    return false;
  }
}

function backToOriginalPage() {
  // Reached through a rewrite, the address bar still shows the page the user wanted.
  // Opened directly, there is nothing to reload, so go to the dashboard.
  // A full page load is intended: the middleware must run again on a fresh request.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  if (window.location.pathname === "/unavailable") window.location.assign("/");
  else window.location.reload();
}

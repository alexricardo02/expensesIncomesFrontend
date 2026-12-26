"use client";

import { AlertCircle, RefreshCw } from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageContext";

/** Shown in place of data that could not be loaded, so that it does not look empty or complete. */
export default function LoadError() {
  const { t } = useLanguage();

  return (
    <div role="alert" className="p-10 text-center space-y-4">
      <p className="inline-flex items-center gap-2 font-medium text-rose-600 dark:text-rose-400">
        <AlertCircle size={18} className="shrink-0" /> {t("errors.loadFailed")}
      </p>
      <div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl transition-colors cursor-pointer"
        >
          <RefreshCw size={18} /> {t("unavailable.retry")}
        </button>
      </div>
    </div>
  );
}

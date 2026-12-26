"use client";

import { ArrowUpCircle, ArrowDownCircle, Wallet } from "lucide-react";
import BalanceChart from "./BalanceChart";
import { formatCurrency } from "@/lib/utils";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { compareMonths, type Summary } from "@/lib/summary";

/** Change against last month. `goodWhen` says which direction is good news for the user. */
function ChangeBadge({ change, goodWhen }: { change: number | null; goodWhen: "up" | "down" }) {
  const { t } = useLanguage();
  const isGood = change !== null && (goodWhen === "up" ? change >= 0 : change <= 0);
  const color =
    change === null
      ? "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
      : isGood
        ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300"
        : "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300";
  const label = change === null ? "—" : `${change >= 0 ? "+" : ""}${change.toFixed(1)}%`;

  return (
    <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap tabular-nums ${color}`}>
      {`${label} ${t("dashboard.kpis.vsLastMonth")}`}
    </span>
  );
}

export default function DashboardKPIs({ summary }: { summary: Summary }) {
  const { t } = useLanguage();
  const { balanceThisMonth, balanceChange, expenseChange } = compareMonths(summary, new Date());

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
        <div className="col-span-2 lg:col-span-1 bg-white dark:bg-slate-900 p-5 md:p-6 rounded-xl shadow-sm border border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-lg shrink-0">
              {/* WHY: Unifying icon size across all desktop KPI cards establishes visual harmony. */}
              <Wallet size={20} />
            </div>
            {/* WHY: Standardizing tracking and base size prevents readability issues across breakpoints. */}
            <span className="text-xs font-bold text-slate-400 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap">
              {t("dashboard.kpis.totalBalance")}
            </span>
          </div>
          <div className="flex items-end justify-between gap-2">
            <div className="flex-1 min-w-0">
              {/* WHY: Aligning font weights and increasing size matches the secondary KPI cards. truncate prevents layout breaks on large numbers. */}
              <h2 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-slate-50 tracking-tight truncate tabular-nums">
                {formatCurrency(summary.balance, summary.primaryCurrency, true)}
              </h2>
              <ChangeBadge change={balanceChange} goodWhen="up" />
            </div>
            <div className="shrink-0">
              <BalanceChart daily={summary.daily} isPositive={balanceThisMonth >= 0} />
            </div>
          </div>
        </div>

        <div className="col-span-1 bg-white dark:bg-slate-900 p-5 md:p-6 rounded-xl shadow-sm border border-slate-100 dark:border-slate-800">
          {/* WHY: Grouping the icon and label on the left standardizes the header layout across all cards instead of mixing space-between alignments. */}
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-lg shrink-0">
              <ArrowUpCircle size={20} />
            </div>
            <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider truncate">
              {t("dashboard.kpis.incomes")}
            </span>
          </div>
          <h2 className="text-2xl md:text-3xl font-bold text-emerald-600 dark:text-emerald-400 tracking-tight truncate tabular-nums">
            {formatCurrency(summary.totalIncome, summary.primaryCurrency, true)}
          </h2>
        </div>

        <div className="col-span-1 bg-white dark:bg-slate-900 p-5 md:p-6 rounded-xl shadow-sm border border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 rounded-lg shrink-0">
              <ArrowDownCircle size={20} />
            </div>
            <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider truncate">
              {t("dashboard.kpis.expenses") || "Expenses"}
            </span>
          </div>
          <h2 className="text-2xl md:text-3xl font-bold text-rose-600 dark:text-rose-400 tracking-tight truncate tabular-nums">
            {formatCurrency(summary.totalExpense, summary.primaryCurrency, true)}
          </h2>
          <ChangeBadge change={expenseChange} goodWhen="down" />
        </div>
      </div>

    </>
  );
}
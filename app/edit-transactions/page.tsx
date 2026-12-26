import {
  ArrowLeft,
} from "lucide-react";
import Link from "next/link";
import TransactionTable from "../components/TransactionTable";
import { cookies } from "next/headers"
import { idOf } from "@/lib/fetchAllPages";
import LoadError from "../components/LoadError";
import { PAGE_DEADLINE_MS, type FetchFailure } from "@/lib/serverFetch";
import { fetchTransactions, newestFirst } from "@/lib/transactions";
import { redirect } from "next/navigation";
import { getTranslation, type Locale } from "@/lib/i18n/translations";

export const maxDuration = 60;

async function getTransactions(token: string): Promise<{ ok: true; transactions: any[] } | FetchFailure> {
  const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8080/api";
  const result = await fetchTransactions(baseUrl, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(PAGE_DEADLINE_MS),
  });
  if (!result.ok) return result;

  const transactions = [
    ...result.incomes.map((income) => toRow(income, "income", `in-${idOf(income)}`)),
    ...result.expenses.map((expense) => toRow(expense, "expense", `ex-${idOf(expense)}`)),
  ].sort(newestFirst);
  return { ok: true, transactions };
}

function toRow(transaction: any, kind: "income" | "expense", displayId: string) {
  const categoryName = transaction.categoryName || "Uncategorized";
  return { ...transaction, kind, displayId, typeName: categoryName, type: categoryName };
}

export default async function EditTransactionsPage() {

  const cookieStore = await cookies();
  const localeCookie = cookieStore.get("locale")?.value;
  const locale = (localeCookie === "es" || localeCookie === "de" ? localeCookie : "en") as Locale;
  const t = (path: string, params?: Record<string, string | number>) => {
    const translated = getTranslation(path, locale, params);
    return typeof translated === "string" ? translated : String(translated);
  };

  const token = cookieStore.get("auth_token")?.value;
  if (!token) redirect("/login");
  const result = await getTransactions(token);

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 p-4 md:p-8 dark:bg-slate-950 dark:text-slate-100">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex items-center justify-between mb-6">
          <Link
            href="/"
            className="flex items-center text-slate-500 hover:text-slate-800 group transition-colors cursor-pointer dark:text-slate-400 dark:hover:text-slate-100"
          >
            <ArrowLeft
              size={20}
              className="mr-2 group-hover:-translate-x-1 transition-transform cursor-pointer"
            />
            {t("common.backToDashboard")}
          </Link>
        </div>

        <section className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden dark:bg-slate-900 dark:border-slate-800">
          {result.ok ? (
            <TransactionTable initialTransactions={result.transactions} />
          ) : result.coldStart ? (
            <div className="p-10 text-center text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 font-medium">
              {t("statistics.coldStart")}
            </div>
          ) : (
            <LoadError />
          )}
        </section>
      </div>
    </main>
  );
}

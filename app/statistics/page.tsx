import { cookies } from "next/headers";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import StatisticsContent from "./StatisticsContent";
import LoadFailure from "../components/LoadFailure";
import { fetchWithRetry, PAGE_DEADLINE_MS } from "@/lib/serverFetch";
import { summaryQuery, toStatistics, type Filters } from "@/lib/summary";
import { fetchTransactions, newestFirst } from "@/lib/transactions";
import { redirect } from "next/navigation";
import { getTranslation, type Locale } from "@/lib/i18n/translations";

export const maxDuration = 60;

async function getStatistics(token: string, filters: Filters) {
  const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8080/api";
  const options = {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(PAGE_DEADLINE_MS),
  };
  const [summary, transactions, categories] = await Promise.all([
    fetchWithRetry(`${baseUrl}/summary?${summaryQuery(filters)}`, options),
    fetchTransactions(baseUrl, options, filters),
    fetchWithRetry(`${baseUrl}/categories`, options),
  ]);
  if (!summary.ok) return summary;
  if (!transactions.ok) return transactions;
  if (!categories.ok) return categories;

  return {
    ok: true as const,
    data: {
      ...toStatistics(summary.data),
      categories: categories.data,
      currentParams: filters,
      transactions: [
        ...transactions.incomes.map((income) => ({ ...income, type: "INCOME" })),
        ...transactions.expenses.map((expense) => ({ ...expense, type: "EXPENSE" })),
      ].sort(newestFirst),
    },
  };
}

export default async function Page({ searchParams }: { searchParams: { [key: string]: string | undefined } }) {
  const cookieStore = await cookies();
  const localeCookie = cookieStore.get("locale")?.value;
  const locale = (localeCookie === "es" || localeCookie === "de" ? localeCookie : "en") as Locale;
  const t = (path: string, params?: Record<string, string | number>) => {
    const translated = getTranslation(path, locale, params);
    return typeof translated === "string" ? translated : String(translated);
  };
  const token = cookieStore.get("auth_token")?.value;
  if (!token) redirect("/login");

  const result = await getStatistics(token, await searchParams);

  if (result.ok) return <StatisticsContent data={result.data} />;

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4 md:p-8 text-slate-900 dark:text-slate-100">
      <div className="max-w-6xl mx-auto space-y-8">
        <Link href="/" className="inline-flex items-center text-slate-500 hover:text-emerald-600 transition-colors group">
          <ArrowLeft size={20} className="mr-2 group-hover:-translate-x-1 transition-transform" />
          {t("statistics.backToDashboard")}
        </Link>
        <LoadFailure failure={result} />
      </div>
    </main>
  );
}
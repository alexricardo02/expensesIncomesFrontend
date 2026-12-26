import { cookies } from "next/headers";
import StatisticsContent from "./StatisticsContent";
import { fetchWithRetry } from "@/lib/serverFetch";
import { summaryQuery, toStatistics, transactionQuery, transactionType, type Filters } from "@/lib/summary";
import { redirect } from "next/navigation";
import { getTranslation, type Locale } from "@/lib/i18n/translations";

export const maxDuration = 60;

/** Returns "coldStart" when the backend did not answer, and null when the statistics could not be loaded. */
async function getStatistics(token: string, filters: Filters) {
  const listQuery = transactionQuery(filters);
  listQuery.set("size", "1000");

  try {
    const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
    const options = { headers: { Authorization: `Bearer ${token}` } };
    const [summaryRes, incRes, expRes, catRes] = await Promise.all([
      fetchWithRetry(`${baseUrl}/summary?${summaryQuery(filters)}`, options),
      fetchWithRetry(`${baseUrl}/incomes?${listQuery}`, options),
      fetchWithRetry(`${baseUrl}/expenses?${listQuery}`, options),
      fetchWithRetry(`${baseUrl}/categories`, options),
    ]);

    if (summaryRes.coldStart || incRes.coldStart || expRes.coldStart || catRes.coldStart) return "coldStart";
    if (!summaryRes.ok) return null;

    const type = transactionType(filters);
    const incomes = type !== "EXPENSE" && incRes.ok ? incRes.data?.content || [] : [];
    const expenses = type !== "INCOME" && expRes.ok ? expRes.data?.content || [] : [];
    const transactions = [
      ...incomes.map((income: any) => ({ ...income, type: "INCOME" })),
      ...expenses.map((expense: any) => ({ ...expense, type: "EXPENSE" })),
    ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return {
      ...toStatistics(summaryRes.data),
      categories: Array.isArray(catRes.data) ? catRes.data : [],
      currentParams: filters,
      transactions,
    };
  } catch (error) {
    console.error("Failed to fetch aggregate statistics:", error);
    return null;
  }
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

  const data = await getStatistics(token, await searchParams);

  if (data === "coldStart") {
    return (
      <div className="p-8 mt-10 text-center text-amber-700 bg-amber-50 max-w-2xl mx-auto rounded-xl font-medium border border-amber-200">
        {t("statistics.coldStart")}
      </div>
    );
  }

  return <StatisticsContent data={data} />;
}
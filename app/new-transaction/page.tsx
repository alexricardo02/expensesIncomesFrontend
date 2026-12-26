"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Save, DollarSign, Calendar, Tag, FileText, Globe, ChevronDown, CreditCard } from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { createIdempotencyKeys } from "@/lib/idempotency";
import { AMOUNT_ERROR_KEYS, parsePositiveAmount } from "@/lib/amount";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { apiFetch } from "@/lib/apiFetch";
import { errorMessage, isServiceUnavailable } from "@/lib/serviceError";


interface Category {
  categoryId: number;
  name: string;
  type: string;
}

export default function NewTransactionPage() {
  const router = useRouter();
  const [type, setType] = useState<"income" | "expense">("expense");
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoadingCategories, setIsLoadingCategories] = useState(true);
  const [amountError, setAmountError] = useState("");
  const [idempotencyKeys] = useState(() => createIdempotencyKeys());
  const { t } = useLanguage();

  useEffect(() => {
    const fetchCategories = async () => {

      try {
        const res = await apiFetch("/api/categories", {
          credentials: "include",
          headers: { "Content-Type": "application/json" }
        });
        if (res.ok) {
          const data = await res.json();
          setCategories(data);
        } else if (isServiceUnavailable(res.status)) {
          toast.error(t("errors.serviceUnavailable"));
        }
      } catch (error) {
        console.error("Error fetching categories:", error);
      } finally {
        setIsLoadingCategories(false);
      }
    };

    fetchCategories();
  }, [t]);

  const [formData, setFormData] = useState({
    amount: "",
    currency: "USD",
    date: new Date().toISOString().split("T")[0],
    categoryId: "",
    description: "",
    paymentMethod: "DEBIT_CARD"
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.categoryId || formData.categoryId === "") {
      toast.error(t("transactions.table.selectCategory"));
      return;
    }

    const amount = parsePositiveAmount(formData.amount);
    if (!amount.ok) {
      setAmountError(t(AMOUNT_ERROR_KEYS[amount.reason]));
      return;
    }

    const loadingToast = toast.loading(t("common.loading"));

    const selectedCategory = dynamicCategories.find(c => c.categoryId.toString() === formData.categoryId);

    const transactionData: any = {
      amount: amount.value,
      currency: formData.currency,
      date: formData.date,
      description: formData.description,
      categoryId: parseInt(formData.categoryId, 10),
      paymentMethod: formData.paymentMethod
    };

    try {
      const endpoint = type === "income" ? "/api/incomes" : "/api/expenses";

      const res = await apiFetch(endpoint, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKeys.keyFor(endpoint, transactionData),
        },
        body: JSON.stringify(transactionData),
      });

      if (res.ok) {
        idempotencyKeys.succeeded();
        toast.success(t("transactions.table.updateSuccess"), { id: loadingToast });
        setTimeout(() => {
          router.refresh();
          router.push("/");
        }, 1200);
      } else {
        toast.error(`Error: ${await errorMessage(res, t, t("common.error"))}`, { id: loadingToast });
      }
    } catch {
      toast.error(t("errors.serviceUnavailable"), { id: loadingToast });
    }
  };

  const dynamicCategories = categories.filter(cat => cat.type === type);

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4 md:p-8">

      <Toaster position="top-right" />
      <div className="max-w-2xl mx-auto">
        <button
          onClick={() => router.push("/")}
          className="flex items-center text-slate-500 hover:text-slate-800 mb-6 group transition-colors cursor-pointer"
        >
          <ArrowLeft
            size={20}
            className="mr-2 group-hover:-translate-x-1 transition-transform cursor-pointer"
          />
          {t("common.backToDashboard")}
        </button>

        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200/60 dark:border-slate-800 overflow-hidden">
          <div className="p-6 md:p-8 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
              {t("common.newTransaction")}
            </h1>
            <p className="text-slate-500 mt-1">
              {t("transactions.form.subtitle", { type: t(`common.${type}`) })}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="p-6 md:p-8 space-y-6">
            <div className="flex p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              {(["expense", "income"] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => { setType(opt); setFormData({ ...formData, categoryId: "" }); }}
                  className={`cursor-pointer flex-1 py-2.5 rounded-lg font-semibold capitalize transition-all duration-200 ${type === opt ? "bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm" : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"}`}
                >
                  {t(`common.${opt}`)}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-1.5">
                <label htmlFor="tx-amount" className="text-sm font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                  <DollarSign size={16} className="text-emerald-500" /> {t("common.amount")}
                </label>
                <input
                  id="tx-amount"
                  required
                  type="number"
                  step="any"
                  aria-invalid={amountError !== ""}
                  aria-describedby="tx-amount-error"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-emerald-500 outline-none transition-all font-medium text-base text-slate-900 placeholder:text-slate-400 tabular-nums"
                  placeholder="0.00"
                  value={formData.amount}
                  onChange={(e) => {
                    setAmountError("");
                    setFormData({ ...formData, amount: e.target.value });
                  }}
                />
                {amountError && (
                  <p id="tx-amount-error" role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    {amountError}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="tx-currency" className="text-sm font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                  <Globe size={16} className="text-emerald-500" /> {t("transactions.table.currency")}
                </label>
                <div className="relative">
                  <select
                    id="tx-currency"
                    className="w-full appearance-none px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-emerald-500 outline-none transition-all font-medium text-slate-900"
                    value={formData.currency}
                    onChange={(e) =>
                      setFormData({ ...formData, currency: e.target.value })
                    }
                  >
                    <option value="USD">USD - Dollars</option>
                    <option value="EUR">EUR - Euros</option>
                    <option value="GBP">GBP - Pounds</option>
                    <option value="JPY">JPY - Japanese Yen</option>
                    <option value="ARS">ARS - Argentine Pesos</option>
                  </select>
                  <ChevronDown
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    size={18}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="tx-payment-method" className="text-sm font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                <CreditCard size={16} className="text-emerald-500" /> {t("transactions.table.paymentMethod")}
              </label>
              <div className="relative">
                <select
                  id="tx-payment-method"
                  required
                  className="text-slate-900 w-full appearance-none px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-emerald-500 outline-none transition-all font-medium"
                  value={formData.paymentMethod}
                  onChange={(e) => setFormData({ ...formData, paymentMethod: e.target.value })}
                >
                  <option value="CASH">Cash</option>
                  <option value="CREDIT_CARD">Credit Card</option>
                  <option value="DEBIT_CARD">Debit Card</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="OTHER">Other</option>
                </select>
                <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400" size={18} />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-1.5">
                <label htmlFor="tx-category" className="text-sm font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                  <Tag size={16} className="text-emerald-500" /> {t("common.category")}
                </label>
                <div className="relative">
                  <select
                    id="tx-category"
                    required
                    className="text-slate-900 w-full appearance-none px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-emerald-500 outline-none transition-all font-medium"
                    value={formData.categoryId}
                    onChange={(e) =>
                      setFormData({ ...formData, categoryId: e.target.value })
                    }
                  >
                    <option value="" disabled>
                      {isLoadingCategories ? t("common.loading") : t("transactions.table.selectCategory")}
                    </option>
                    {dynamicCategories.map((cat) => (
                      <option key={cat.categoryId} value={cat.categoryId.toString()}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400"
                    size={18}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="tx-date" className="text-sm font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                  <Calendar size={16} className="text-emerald-500" /> {t("common.date")}
                </label>
                <input
                  id="tx-date"
                  required
                  type="date"
                  className="text-slate-900 w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-emerald-500 outline-none transition-all font-medium"
                  value={formData.date}
                  onChange={(e) =>
                    setFormData({ ...formData, date: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="tx-description" className="text-sm font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                <FileText size={16} className="text-emerald-500" /> {t("common.description")}
              </label>
              <textarea
                id="tx-description"
                rows={3}
                placeholder="Add a note..."
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500 focus:ring-2 focus:ring-emerald-500 outline-none transition-all resize-none font-medium text-slate-900 placeholder:text-slate-400"
                value={formData.description}
                onChange={(e) =>
                  setFormData({ ...formData, description: e.target.value })
                }
              />
            </div>

            <button
              type="submit"
              className="cursor-pointer w-full flex items-center justify-center gap-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3.5 rounded-xl shadow-md shadow-emerald-200 dark:shadow-none transition-colors text-base"
            >
              <Save size={20} />
              {t("common.save")}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}

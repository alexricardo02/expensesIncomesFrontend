"use client";

import React, { useState } from "react";
import Papa from "papaparse";
import { useRouter } from "next/navigation";
import { ArrowLeft, Upload, CheckCircle2, AlertTriangle, AlertCircle } from "lucide-react";
import toast, { Toaster } from "react-hot-toast";
import { parseLocalizedAmount, type AmountResult } from "@/lib/amount";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { apiFetch } from "@/lib/apiFetch";
import { errorMessage } from "@/lib/serviceError";

type Row = Record<string, string>;
type KindMode = "signed" | "separate";
type DateFmt = "YYYY-MM-DD" | "DD/MM/YYYY" | "MM/DD/YYYY";
type CurrencyMode = "fixed" | "column";
type Delimiter = "auto" | "," | ";";

const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "ARS"];
const PAYMENT_METHODS = ["CASH", "CREDIT_CARD", "DEBIT_CARD", "BANK_TRANSFER", "OTHER"];

function parseDate(raw: string, fmt: DateFmt): string | null {
  const clean = raw.trim();
  if (!clean) return null;
  if (fmt === "YYYY-MM-DD") return /^\d{4}-\d{2}-\d{2}/.test(clean) ? clean.slice(0, 10) : null;
  const parts = clean.split(/[\/\-]/);
  if (parts.length !== 3) return null;
  const [a, b, y] = parts;
  const [dd, mm] = fmt === "DD/MM/YYYY" ? [a, b] : [b, a];
  if (!dd || !mm || !y) return null;
  return `${y.padStart(4, "20")}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
}

/** The value in the selected column. "" means that none is selected, but a file can have a column named "". */
function cell(row: Row, column: string): string | undefined {
  return column ? row[column] : undefined;
}

function hasTooManyDecimals(amount: AmountResult): boolean {
  return !amount.ok && amount.reason === "tooManyDecimals";
}

const HeaderSelect = ({ 
  label, 
  field, 
  map, 
  setMap, 
  headers 
}: { 
  label: string; 
  field: string; 
  map: Record<string, string>; 
  setMap: React.Dispatch<React.SetStateAction<Record<string, string>>>; 
  headers: string[]; 
}) => (
  <div>
    <label htmlFor={`map-${field}`} className="block text-xs font-bold text-slate-500 uppercase mb-1">{label}</label>
    <select
      id={`map-${field}`}
      value={map[field]}
      onChange={(e) => setMap({ ...map, [field]: e.target.value })}
      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
    >
      <option value="">-- none --</option>
      {headers.map((h) => <option key={h} value={h}>{h}</option>)}
    </select>
  </div>
);

export default function ImportPage() {
  const router = useRouter();
  const { t } = useLanguage();
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [kindMode, setKindMode] = useState<KindMode>("signed");
  const [dateFmt, setDateFmt] = useState<DateFmt>("YYYY-MM-DD");
  const [defaultCurrency, setDefaultCurrency] = useState("USD");
  const [defaultPaymentMethod, setDefaultPaymentMethod] = useState("OTHER");
  const [delimiter, setDelimiter] = useState<Delimiter>("auto");
  const [currencyMode, setCurrencyMode] = useState<CurrencyMode>("fixed");

  const [map, setMap] = useState<Record<string, string>>({
    date: "", description: "", category: "",
    amount: "", chargeCol: "", creditCol: "", currencyCol: "",
  });

  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ imported: number; skipped: number; errors: string[] } | null>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const forcedDelimiter = delimiter === "auto" ? undefined : delimiter;
    Papa.parse<Row>(file, {
      header: true,
      skipEmptyLines: "greedy",
      encoding: "UTF-8",
      delimiter: forcedDelimiter,
      delimitersToGuess: [",", ";", "\t", "|"],
      transformHeader: (h) => h.trim().replace(/^\uFEFF/, ""),
      complete: (res) => {
        const fields = res.meta.fields || [];
        const data = res.data;

        if (!forcedDelimiter && fields.length === 1 && fields[0].includes(";")) {
          Papa.parse<Row>(file, {
            header: true,
            skipEmptyLines: "greedy",
            encoding: "UTF-8",
            delimiter: ";",
            transformHeader: (h) => h.trim().replace(/^\uFEFF/, ""),
            complete: (res2) => {
              setHeaders(res2.meta.fields || []);
              setRows(res2.data);
              setResult(null);
            },
            error: () => toast.error(t("import.parseError")),
          });
          return;
        }

        setHeaders(fields);
        setRows(data);
        setResult(null);
      },
      error: () => toast.error("Could not parse CSV file"),
    });
  };

  const buildPayload = () => {
    const payload: any[] = [];
    const skippedRows: string[] = [];

    rows.forEach((r, idx) => {
      const dateRaw = map.date ? r[map.date] : "";
      const date = parseDate(dateRaw || "", dateFmt);
      const currency = currencyMode === "column" && map.currencyCol
        ? (r[map.currencyCol] || "").trim().toUpperCase()
        : defaultCurrency;
      if (!date) { skippedRows.push(`Row ${idx + 1}: invalid/missing date`); return; }

      let kind: "income" | "expense";
      let amount: number;

      if (currencyMode === "column" && !currency) {
        skippedRows.push(`Row ${idx + 1}: missing currency value`);
        return;
      }

      if (kindMode === "signed") {
        const parsed = parseLocalizedAmount(cell(r, map.amount));
        if (hasTooManyDecimals(parsed)) { skippedRows.push(t("import.rowTooManyDecimals", { row: idx + 1 })); return; }
        if (!parsed.ok) { skippedRows.push(`Row ${idx + 1}: invalid amount`); return; }
        kind = parsed.value < 0 ? "expense" : "income";
        amount = Math.abs(parsed.value);
      } else {
        const charge = parseLocalizedAmount(cell(r, map.chargeCol));
        const credit = parseLocalizedAmount(cell(r, map.creditCol));
        if (hasTooManyDecimals(charge) || hasTooManyDecimals(credit)) {
          skippedRows.push(t("import.rowTooManyDecimals", { row: idx + 1 }));
          return;
        }
        if (charge.ok && charge.value > 0) { kind = "expense"; amount = charge.value; }
        else if (credit.ok && credit.value > 0) { kind = "income"; amount = credit.value; }
        else { skippedRows.push(`Row ${idx + 1}: no amount in either column`); return; }
      }

      payload.push({
        kind,
        amount,
        currency,
        date,
        categoryName: map.category ? (r[map.category] || "Uncategorized") : "Uncategorized",
        description: map.description ? r[map.description] : "",
        paymentMethod: defaultPaymentMethod,
      });
    });

    return { payload, skippedRows };
  };

  const handleImport = async () => {
    const { payload, skippedRows } = buildPayload();
    if (payload.length === 0) {
      setResult({ imported: 0, skipped: skippedRows.length, errors: skippedRows });
      toast.error(t("import.noValidRows"));
      return;
    }

    setSubmitting(true);
    const toastId = toast.loading(`${t("import.importing")} ${payload.length} ${t("import.imported")}`);
    try {
      const res = await apiFetch("/api/imports/transactions", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json();
        setResult({
          imported: data.imported,
          skipped: data.skipped + skippedRows.length,
          errors: [...skippedRows, ...(data.errors || [])],
        });
        toast.success(`${t("import.importSuccess")} ${data.imported}`, { id: toastId });
      } else {
        toast.error(await errorMessage(res, t, t("import.importFailed")), { id: toastId });
      }
    } catch {
      toast.error(t("import.connectionError"), { id: toastId });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4 md:p-8 text-slate-900 dark:text-slate-100">
      <Toaster position="top-right" />
      <div className="max-w-3xl mx-auto space-y-6">
        <button onClick={() => router.push("/")} className="flex items-center text-slate-500 hover:text-slate-800 text-sm">
          <ArrowLeft size={18} className="mr-2" /> {t("import.backToDashboard")}
        </button>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm p-6 space-y-6">
          <div>
            <h1 className="text-xl font-bold flex items-center gap-2 text-slate-900 dark:text-slate-50"><Upload size={20} className="text-emerald-600 dark:text-emerald-400" /> {t("import.title")}</h1>
            <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">{t("import.subtitle")}</p>
          </div>

          <label className="flex items-center justify-center gap-2 w-full sm:w-auto px-5 py-3 bg-emerald-50 text-emerald-700 border-2 border-dashed border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-800 dark:hover:bg-emerald-500/20 rounded-xl text-sm font-semibold cursor-pointer hover:bg-emerald-100 hover:border-emerald-300 transition-colors">
            <Upload size={18} />
            {rows.length > 0 ? t("import.changeCsvFile") : t("import.chooseCsvFile")}
            <input type="file" accept=".csv" onChange={handleFile} className="hidden" />
          </label>

          {headers.length > 0 && (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="import-delimiter" className="block text-xs font-bold text-slate-500 uppercase mb-1">{t("import.columnSeparator")}</label>
                  <select id="import-delimiter" value={delimiter} onChange={(e) => setDelimiter(e.target.value as Delimiter)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100">
                    <option value="auto">{t("import.autoDetect")}</option>
                    <option value=",">{t("import.comma")}</option>
                    <option value=";">{t("import.semicolon")}</option>
                  </select>
                  <p className="text-[11px] text-slate-400 mt-1">Select before choosing the file.</p>
                </div>
                <div>
                  <label htmlFor="import-kind-mode" className="block text-xs font-bold text-slate-500 uppercase mb-1">{t("import.amountFormat")}</label>
                  <select id="import-kind-mode" value={kindMode} onChange={(e) => setKindMode(e.target.value as KindMode)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100">
                    <option value="signed">{t("import.signed")}</option>
                    <option value="separate">{t("import.separate")}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="import-date-fmt" className="block text-xs font-bold text-slate-500 uppercase mb-1">{t("import.dateFormat")}</label>
                  <select id="import-date-fmt" value={dateFmt} onChange={(e) => setDateFmt(e.target.value as DateFmt)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100">
                    <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                    <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <HeaderSelect label={t("import.dateColumn")} field="date" map={map} setMap={setMap} headers={headers} />
                <HeaderSelect label={t("import.descriptionColumn")} field="description" map={map} setMap={setMap} headers={headers} />
                <HeaderSelect label={t("import.categoryColumn")} field="category" map={map} setMap={setMap} headers={headers} />
                {kindMode === "signed" ? (
                  <HeaderSelect label={t("import.amountColumn")} field="amount" map={map} setMap={setMap} headers={headers} />
                ) : (
                  <>
                    <HeaderSelect label={t("import.chargesColumn")} field="chargeCol" map={map} setMap={setMap} headers={headers} />
                    <HeaderSelect label={t("import.creditsColumn")} field="creditCol" map={map} setMap={setMap} headers={headers} />
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">{t("import.currencySource")}</label>
                  <div className="flex p-1 bg-slate-100 dark:bg-slate-800 rounded-xl mb-2 w-fit">
                    <button type="button" onClick={() => setCurrencyMode("fixed")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${currencyMode === "fixed" ? "bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm" : "text-slate-500 dark:text-slate-400"}`}>
                      {t("import.fixedCurrency")}
                    </button>
                    <button type="button" onClick={() => setCurrencyMode("column")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${currencyMode === "column" ? "bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm" : "text-slate-500 dark:text-slate-400"}`}>
                      {t("import.fromColumn")}
                    </button>
                  </div>

                  {currencyMode === "fixed" ? (
                    <select id="import-default-currency" value={defaultCurrency} onChange={(e) => setDefaultCurrency(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100">
                      {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  ) : (
                    <div className="flex items-center gap-2">
                      <select id="import-currency-col" value={map.currencyCol} onChange={(e) => setMap({ ...map, currencyCol: e.target.value })}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100">
                        <option value="">{t("import.selectColumn")}</option>
                        {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                      </select>
                      <div className="relative group shrink-0">
                        <AlertCircle size={18} className="text-amber-500 cursor-help" />
                        <div className="absolute right-0 bottom-full mb-2 hidden group-hover:block w-56 bg-slate-800 text-white text-xs rounded-lg p-2 shadow-lg z-10">
                          {t("import.currencyHint")}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <label htmlFor="import-payment-method" className="block text-xs font-bold text-slate-500 uppercase mb-1">{t("import.paymentMethod")}</label>
                  <select id="import-payment-method" value={defaultPaymentMethod} onChange={(e) => setDefaultPaymentMethod(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100">
                    {PAYMENT_METHODS.map((p) => <option key={p} value={p}>{p.replace("_", " ")}</option>)}
                  </select>
                </div>
              </div>

              <p className="text-xs text-slate-400">{rows.length} {t("import.rowsDetected")}</p>

              <button
                onClick={handleImport}
                disabled={submitting}
                className="w-full py-3 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {submitting ? t("import.importing") : `${t("import.importButton")} ${rows.length}`}
              </button>
            </>
          )}

          {result && (
            <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2">
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-semibold">
                <CheckCircle2 size={18} /> {result.imported} {t("import.imported")}
              </div>
              {result.skipped > 0 && (
                <div className="text-amber-700 bg-amber-50 dark:bg-amber-950/40 dark:border dark:border-amber-900/50 dark:text-amber-300 rounded-xl p-3 text-sm space-y-1">
                  <div className="flex items-center gap-2 font-semibold"><AlertTriangle size={16} /> {result.skipped} {t("import.skipped")}</div>
                  <ul className="list-disc pl-5 max-h-40 overflow-y-auto">
                    {result.errors.slice(0, 20).map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
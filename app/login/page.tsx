"use client";

import { useState} from "react";
import { useRouter } from "next/navigation";
import Cookies from "js-cookie";
import { Lock, User, AlertCircle, Eye, EyeOff, Info, Wallet } from "lucide-react";
import LegalFooter from "../components/LegalFooter";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { errorMessage } from "@/lib/serviceError";


export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const router = useRouter();
  const { t } = useLanguage();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    const cleanUsername = username ? username.trim().toLowerCase() : "";
    const cleanPassword = password ? password.trim() : "";

    if (!cleanUsername || !cleanPassword) {
      setError(t("auth.login.errors.emptyFields"));
      setLoading(false);
      return;
    }

    try {
      const res = await fetch(`/api/users/login`, {
        method: "POST",
        credentials: "include", // WHY: The proxy sets the auth cookie, so the request must include credentials.
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: cleanUsername, password: cleanPassword }),
      });

      if (!res.ok) {
        setError(await errorMessage(res, t, t("auth.login.errors.invalidCredentials")));
        return;
      }

      const data = await res.json();

      Cookies.set("user_profile", JSON.stringify(data), { expires: 7, path: '/' });
      
      router.push("/");
    } catch {
      setError(t("errors.serviceUnavailable"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50 via-slate-50 to-slate-50 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900 flex items-center justify-center p-4">

      <div className="max-w-md w-full">
        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-2 text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50">
            <Wallet className="text-emerald-600 dark:text-emerald-400" size={28} />
            Finance<span className="text-emerald-600 dark:text-emerald-400">Tracker</span>
          </div>
          <p className="text-slate-500 dark:text-slate-400 mt-2 text-sm">Take control of your money, one transaction at a time.</p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl p-8 border border-slate-100 dark:border-slate-800">
        <div className="text-center mb-6">
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">{t("auth.login.title")}</h1>
        </div>

        <form onSubmit={handleLogin} className="space-y-6">
          {error && (
            <div className="bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 p-3 rounded-lg flex items-center text-sm border border-rose-100 dark:border-rose-900/50">
              <AlertCircle size={18} className="mr-2" />
              {error}
            </div>
          )}

          <div>
            <label htmlFor="login-username" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">{t("auth.login.userLabel")}</label>
            <div className="relative">
              <User className="absolute left-3 top-3 text-slate-400" size={20} />
              <input
                id="login-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="text-slate-900 dark:text-slate-100 w-full pl-10 pr-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all outline-none"
                placeholder={t("auth.login.usernamePlaceholder")}
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">{t("auth.login.passwordLabel")}</label>
            <div className="relative">
              <Lock className="absolute left-3 top-3 text-slate-400" size={20} />
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="text-slate-900 dark:text-slate-100 w-full pl-10 pr-12 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-all outline-none"
                placeholder={t("auth.login.passwordPlaceholder")}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
              >
                {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>
          </div>

          <div className="text-right -mt-2">
            <button
              type="button"
              onClick={() => router.push("/forgot-password")}
              className="text-sm text-emerald-600 dark:text-emerald-400 font-medium hover:underline cursor-pointer"
            >
              {t("auth.login.forgotPassword")}
            </button>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-emerald-600 text-white py-3 rounded-xl font-bold hover:bg-emerald-700 transition-colors shadow-lg shadow-emerald-100 dark:shadow-none disabled:opacity-50 cursor-pointer"
          >
            {loading ? t("auth.login.loggingIn") : t("auth.login.submit")}
          </button>

          <p className="text-center text-sm text-slate-500 dark:text-slate-400 mt-6">
            {t("auth.login.registerPrompt")} {" "}
            <button
              onClick={() => router.push("/register")}
              className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
            >
              {t("auth.login.register")}
            </button>
          </p>
        </form>

        <div className="mt-6 flex gap-3 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/40 p-4 text-sm text-amber-800 dark:text-amber-300">
          <Info size={18} className="mt-0.5 shrink-0" />
          <div className="space-y-1.5">
            <p className="font-semibold">Service notice</p>
            <p>
              This is a portfolio project running on free-tier hosting, so it
              may occasionally load slowly (cold starts).
            </p>
          </div>
        </div>
        
        <LegalFooter />
        </div>
      </div>
    </div>
  );
}
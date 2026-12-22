import { FixedLanguageProvider } from "@/lib/i18n/LanguageContext";

// WHY: The auth pages, footer included, are always in English, even with an
// "es" or "de" locale cookie. The language is only chosen in Settings.
export default function Layout({ children }: { children: React.ReactNode }) {
  return <FixedLanguageProvider locale="en">{children}</FixedLanguageProvider>;
}

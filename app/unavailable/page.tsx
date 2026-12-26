import UnavailableCard from "@/app/components/UnavailableCard";

/**
 * Shown by the middleware (as a rewrite, so the address bar keeps the original
 * URL) when the session could not be refreshed because the backend is down or
 * still starting. The session cookies are untouched.
 */
export default function UnavailablePage() {
  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
      <UnavailableCard />
    </main>
  );
}

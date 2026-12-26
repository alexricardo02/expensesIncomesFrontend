import { SERVICE_UNAVAILABLE_BODY } from "./serviceError";

/**
 * fetch for authenticated calls from client components to the BFF (/api/...).
 *
 * The access token lasts 15 minutes and the middleware does not run for /api,
 * so a page left open goes stale. On a 401 this refreshes the session once and
 * retries the original request once. If the refresh fails for a reason that does
 * not end the session, it answers 503.
 *
 * Do not use it for login, register, forgot-password, reset-password or logout.
 */

type RefreshOutcome = "refreshed" | "rejected" | "failed";

const REFRESH_URL = "/api/users/refresh";

// WHY: The backend rotates the refresh token on every refresh. Parallel 401s must
// share one refresh call, or the later ones would present an already rotated token.
let refreshInFlight: Promise<RefreshOutcome> | null = null;

function refreshSession(): Promise<RefreshOutcome> {
  refreshInFlight ??= (async (): Promise<RefreshOutcome> => {
    try {
      const res = await fetch(REFRESH_URL, { method: "POST", credentials: "include" });
      if (res.ok) return "refreshed";
      if (res.status === 401 || res.status === 403) return "rejected";
      return "failed";
    } catch {
      return "failed";
    }
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const options: RequestInit = { credentials: "include", ...init };
  const response = await fetch(input, options);
  if (response.status !== 401) return response;

  const outcome = await refreshSession();
  if (outcome === "refreshed") return fetch(input, options);

  if (outcome === "rejected") {
    // The session is over.
    window.location.assign("/login");
    return response;
  }
  // "failed": the backend could not refresh right now (asleep, 5xx, 429, offline).
  // WHY: The original 401 would read as wrong credentials, but the request was never judged.
  return Response.json(SERVICE_UNAVAILABLE_BODY, { status: 503 });
}

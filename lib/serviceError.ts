/** The backend or something in front of it cannot answer right now. A gateway may say so with 502 or 504. */
export function isServiceUnavailable(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

/** Body of the 503 answers created in this app. It has the shape of the backend's errors. */
export const SERVICE_UNAVAILABLE_BODY = { status: 503, message: "Service temporarily unavailable" };

/**
 * What to tell the user about a failed response. An outage gets one generic,
 * translated text: which service failed is none of the user's business. The body
 * may not be JSON, because gateways answer with HTML.
 */
export async function errorMessage(res: Response, t: (key: string) => string, fallback: string): Promise<string> {
  if (isServiceUnavailable(res.status)) return t("errors.serviceUnavailable");
  // The backend's rate limiter sends no `message`, so the fallback would hide the real reason.
  if (res.status === 429) return t("errors.tooManyAttempts");
  const body = await res.json().catch(() => null);
  return typeof body?.message === "string" && body.message ? body.message : fallback;
}

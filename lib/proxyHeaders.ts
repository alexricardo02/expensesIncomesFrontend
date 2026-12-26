export const CLIENT_IP_HEADER = "X-Client-IP";
export const PROXY_SECRET_HEADER = "X-Proxy-Secret";

/**
 * Headers that tell the backend which client a request comes from, so its rate
 * limits apply per user and not to the frontend's servers as a whole.
 *
 * Empty when PROXY_SHARED_SECRET is not set or the address is unknown: the
 * backend ignores the address without the secret, so there is nothing to send.
 */
export function clientIpHeaders(incoming: Headers): Record<string, string> {
  const secret = process.env.PROXY_SHARED_SECRET;
  // WHY: Vercel overwrites x-forwarded-for, so the browser cannot forge its first entry.
  const clientIp = incoming.get("x-forwarded-for")?.split(",", 1)[0].trim();
  if (!secret || !clientIp) return {};
  return { [CLIENT_IP_HEADER]: clientIp, [PROXY_SECRET_HEADER]: secret };
}

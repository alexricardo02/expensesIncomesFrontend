import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const PROBE_TIMEOUT_MS = 8000;

/**
 * Tells /unavailable whether the backend is answering again.
 *
 * WHY: It checks the liveness probe only. /actuator/health also queries the
 * database, and polling it would burn the Neon quota.
 */
export async function GET() {
  const origin = new URL(process.env.NEXT_PUBLIC_API_BASE_URL ?? "").origin;
  let up = false;
  try {
    const res = await fetch(`${origin}/actuator/health/liveness`, {
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    if (res.ok) {
      const body = await res.json().catch(() => null);
      up = body?.status === "UP";
    }
  } catch {
    up = false;
  }
  return NextResponse.json({ up }, { status: up ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}

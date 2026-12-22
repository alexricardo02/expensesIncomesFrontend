import { describe, expect, it } from "vitest";
import nextConfig from "./next.config";

async function headersForAllRoutes(): Promise<Record<string, string>> {
  const rules = (await nextConfig.headers?.()) ?? [];
  const rule = rules.find((r) => r.source === "/:path*");
  expect(rule, "a header rule for every route").toBeDefined();
  return Object.fromEntries(rule!.headers.map((h) => [h.key.toLowerCase(), h.value]));
}

describe("security headers", () => {
  it("sends HSTS, nosniff and a strict referrer policy", async () => {
    const headers = await headersForAllRoutes();

    expect(headers["strict-transport-security"]).toMatch(/^max-age=(\d+); includeSubDomains$/);
    expect(Number(headers["strict-transport-security"].match(/max-age=(\d+)/)![1])).toBeGreaterThanOrEqual(31536000);
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  });

  it("denies powerful browser features", async () => {
    const policy = (await headersForAllRoutes())["permissions-policy"];

    for (const feature of ["camera", "microphone", "geolocation", "payment", "usb"]) {
      expect(policy).toContain(`${feature}=()`);
    }
  });

  it("sends a CSP limited to framing, base, object and form directives", async () => {
    const csp = (await headersForAllRoutes())["content-security-policy"];
    const directives = csp.split(";").map((d) => d.trim()).filter(Boolean);

    expect(directives).toEqual([
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "object-src 'none'",
      "form-action 'self'",
    ]);
    // script-src needs nonces in Next.js and is a separate piece of work.
    expect(csp).not.toMatch(/script-src|default-src/);
  });
});

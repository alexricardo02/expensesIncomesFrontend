import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clientIpHeaders } from "./proxyHeaders";

beforeEach(() => vi.stubEnv("PROXY_SHARED_SECRET", "s3cret"));
afterEach(() => vi.unstubAllEnvs());

describe("clientIpHeaders", () => {
  it("identifies the client with the address set by the hosting platform", () => {
    expect(clientIpHeaders(new Headers({ "x-forwarded-for": "203.0.113.7" }))).toEqual({
      "X-Client-IP": "203.0.113.7",
      "X-Proxy-Secret": "s3cret",
    });
  });

  it("uses the first address when there are several", () => {
    const headers = clientIpHeaders(new Headers({ "x-forwarded-for": " 2001:db8::1 , 10.0.0.1" }));
    expect(headers["X-Client-IP"]).toBe("2001:db8::1");
  });

  it.each([{}, { "x-forwarded-for": "" }, { "x-forwarded-for": " , 10.0.0.1" }])(
    "does not send the secret without a client address (%o)",
    (init) => {
      expect(clientIpHeaders(new Headers(init as Record<string, string>))).toEqual({});
    },
  );

  it("sends nothing when the secret is not configured", () => {
    vi.stubEnv("PROXY_SHARED_SECRET", "");
    expect(clientIpHeaders(new Headers({ "x-forwarded-for": "203.0.113.7" }))).toEqual({});
  });
});

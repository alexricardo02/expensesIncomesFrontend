import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("BFF proxy", () => {
  it("forwards each backend cookie as its own Set-Cookie header", async () => {
    const cookies = [
      "auth_token=new-access; Path=/; Max-Age=900; Expires=Thu, 23 Dec 2027 10:15:00 GMT; HttpOnly; Secure; SameSite=None",
      "refresh_token=new-refresh; Path=/; Max-Age=604800; Expires=Wed, 29 Dec 2027 10:00:00 GMT; HttpOnly; Secure; SameSite=None",
    ];
    const headers = new Headers({ "content-type": "application/json" });
    cookies.forEach((c) => headers.append("set-cookie", c));
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 200, headers }));

    const request = new NextRequest("http://app.test/api/users/refresh", {
      method: "POST",
      headers: { cookie: "refresh_token=old-refresh" },
    });
    const response = await POST(request, { params: Promise.resolve({ path: ["users", "refresh"] }) });

    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie()).toEqual(cookies);
  });
});

describe("BFF proxy client identification", () => {
  async function sentHeaders(browserHeaders: Record<string, string>): Promise<Headers> {
    fetchMock.mockResolvedValueOnce(Response.json([]));
    const request = new NextRequest("http://app.test/api/categories", { headers: browserHeaders });
    await GET(request, { params: Promise.resolve({ path: ["categories"] }) });
    return new Headers(fetchMock.mock.calls[0][1].headers);
  }

  const forged = { "X-Client-IP": "1.2.3.4", "X-Proxy-Secret": "guess" };

  it("sends the client address with the shared secret", async () => {
    vi.stubEnv("PROXY_SHARED_SECRET", "s3cret");

    const headers = await sentHeaders({ "x-forwarded-for": "203.0.113.7" });

    expect(headers.get("x-client-ip")).toBe("203.0.113.7");
    expect(headers.get("x-proxy-secret")).toBe("s3cret");
  });

  it("replaces headers forged by the browser", async () => {
    vi.stubEnv("PROXY_SHARED_SECRET", "s3cret");

    const headers = await sentHeaders({ ...forged, "x-forwarded-for": "203.0.113.7" });

    expect(headers.get("x-client-ip")).toBe("203.0.113.7");
    expect(headers.get("x-proxy-secret")).toBe("s3cret");
  });

  it.each([
    ["the secret is not configured", "", { "x-forwarded-for": "203.0.113.7" }],
    ["the client address is unknown", "s3cret", {}],
  ])("drops forged headers when %s", async (_case, secret, platformHeaders) => {
    vi.stubEnv("PROXY_SHARED_SECRET", secret);

    const headers = await sentHeaders({ ...forged, ...platformHeaders });

    expect(headers.has("x-client-ip")).toBe(false);
    expect(headers.has("x-proxy-secret")).toBe(false);
  });
});

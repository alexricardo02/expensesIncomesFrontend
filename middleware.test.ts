import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config, middleware } from "./middleware";

const BACKEND = "http://backend.test/api";

function jwt(expiresInSeconds: number): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  return `${encode({ alg: "HS256" })}.${encode({ sub: "user", exp })}.signature`;
}

function pageRequest(cookies: Record<string, string>, path = "/"): NextRequest {
  const cookie = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
  return new NextRequest(`http://app.test${path}`, { headers: cookie ? { cookie } : {} });
}

function refreshResponse(status: number, setCookies: string[] = []): Response {
  const headers = new Headers();
  setCookies.forEach((c) => headers.append("set-cookie", c));
  return new Response(null, { status, headers });
}

/** The cookies a server component rendered for this request will see. */
function forwardedRequestCookies(response: Response): string {
  const overridden = response.headers.get("x-middleware-override-headers") ?? "";
  expect(overridden.split(",")).toContain("cookie");
  return response.headers.get("x-middleware-request-cookie") ?? "";
}

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", BACKEND);
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("middleware session refresh", () => {
  const newAccess = jwt(900);
  const rotatedCookies = [
    `auth_token=${newAccess}; Path=/; Max-Age=900; HttpOnly; Secure; SameSite=None`,
    "refresh_token=rotated-refresh; Path=/; Expires=Wed, 29 Dec 2027 10:00:00 GMT; HttpOnly; Secure; SameSite=None",
  ];

  it("refreshes an expired access token and passes the new cookies to the page", async () => {
    fetchMock.mockResolvedValueOnce(refreshResponse(200, rotatedCookies));

    const response = await middleware(pageRequest({ auth_token: jwt(-60), refresh_token: "old-refresh" }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BACKEND}/users/refresh`);
    expect(init.method).toBe("POST");
    expect(init.headers.Cookie).toBe("refresh_token=old-refresh");

    expect(response.headers.get("x-middleware-next")).toBe("1");
    const cookies = forwardedRequestCookies(response);
    expect(cookies).toContain(`auth_token=${newAccess}`);
    expect(cookies).toContain("refresh_token=rotated-refresh");
    expect(response.headers.getSetCookie()).toEqual(rotatedCookies);
  });

  it("refreshes when the access token is missing", async () => {
    fetchMock.mockResolvedValueOnce(refreshResponse(200, rotatedCookies));

    const response = await middleware(pageRequest({ refresh_token: "old-refresh" }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(forwardedRequestCookies(response)).toContain(`auth_token=${newAccess}`);
    expect(response.headers.getSetCookie()).toEqual(rotatedCookies);
  });

  it("does not call the backend when the access token is still valid", async () => {
    const response = await middleware(pageRequest({ auth_token: jwt(600), refresh_token: "old-refresh" }));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it.each([401, 403])("ends the session when the refresh endpoint answers %i", async (status) => {
    fetchMock.mockResolvedValueOnce(refreshResponse(status));

    const response = await middleware(pageRequest({ auth_token: jwt(-60), refresh_token: "revoked" }));

    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location")!).pathname).toBe("/login");
    const cleared = response.headers.getSetCookie();
    for (const name of ["auth_token", "refresh_token"]) {
      const header = cleared.find((c) => c.startsWith(`${name}=;`));
      expect(header, `${name} is cleared`).toBeDefined();
      expect(header).toMatch(/Path=\//);
      expect(header).toMatch(/Max-Age=0/);
      expect(header).toMatch(/HttpOnly/);
      expect(header).toMatch(/Secure/);
      expect(header).toMatch(/SameSite=none/i);
      expect(header).not.toMatch(/Domain=/i);
    }
  });

  it("redirects to /login when there is no session at all", async () => {
    const response = await middleware(pageRequest({}));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(new URL(response.headers.get("location")!).pathname).toBe("/login");
  });
});

describe("middleware client identification", () => {
  async function refreshHeaders(browserHeaders: Record<string, string>): Promise<Headers> {
    fetchMock.mockResolvedValueOnce(refreshResponse(503));
    const request = new NextRequest("http://app.test/", {
      headers: { cookie: "refresh_token=old-refresh", ...browserHeaders },
    });
    await middleware(request);
    return new Headers(fetchMock.mock.calls[0][1].headers);
  }

  const browserHeaders = { "x-forwarded-for": "203.0.113.7", "X-Client-IP": "1.2.3.4", "X-Proxy-Secret": "guess" };

  it("sends the real client address and the secret with the refresh, not the forged ones", async () => {
    vi.stubEnv("PROXY_SHARED_SECRET", "s3cret");

    const headers = await refreshHeaders(browserHeaders);

    expect(headers.get("x-client-ip")).toBe("203.0.113.7");
    expect(headers.get("x-proxy-secret")).toBe("s3cret");
    expect(headers.get("cookie")).toBe("refresh_token=old-refresh");
  });

  it("sends neither header when the secret is not configured", async () => {
    vi.stubEnv("PROXY_SHARED_SECRET", "");

    const headers = await refreshHeaders(browserHeaders);

    expect(headers.has("x-client-ip")).toBe(false);
    expect(headers.has("x-proxy-secret")).toBe(false);
  });
});

describe("middleware when the backend is unreachable", () => {
  const session = { auth_token: jwt(-60), refresh_token: "still-valid" };

  function expectUnavailableRewrite(response: Response) {
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("x-middleware-rewrite")).toBe("http://app.test/unavailable");
    // The session must survive: no cookie is touched.
    expect(response.headers.getSetCookie()).toEqual([]);
  }

  it.each([429, 500, 502, 503])("keeps the session and rewrites to /unavailable on %i", async (status) => {
    fetchMock.mockResolvedValueOnce(refreshResponse(status));

    const response = await middleware(pageRequest(session, "/statistics"));

    expectUnavailableRewrite(response);
  });

  it("keeps the session and rewrites to /unavailable on a network error", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    expectUnavailableRewrite(await middleware(pageRequest(session)));
  });

  it("gives up on a slow refresh and rewrites to /unavailable", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementationOnce(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal!.addEventListener("abort", () =>
              reject(new DOMException("The operation was aborted.", "AbortError")),
            );
          }),
      );

      const pending = middleware(pageRequest(session));
      await vi.advanceTimersByTimeAsync(30_000);

      expectUnavailableRewrite(await pending);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("middleware matcher", () => {
  it.each(["/", "/statistics", "/edit-transactions"])("runs on %s", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
  });

  it.each(["/unavailable", "/api/backend-status", "/login"])("does not run on %s", (url) => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
  });
});

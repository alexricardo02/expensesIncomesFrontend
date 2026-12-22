import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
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

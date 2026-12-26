import { NextRequest, NextResponse } from "next/server";
import { CLIENT_IP_HEADER, PROXY_SECRET_HEADER, clientIpHeaders } from "@/lib/proxyHeaders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BACKEND_URL = process.env.NEXT_PUBLIC_API_BASE_URL;

async function proxy(request: NextRequest, path: string[]) {
  const targetUrl = `${BACKEND_URL}/${path.join("/")}${request.nextUrl.search}`;
  const token = request.cookies.get("auth_token")?.value;

  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("content-length");

  // WHY: Only this proxy may identify the client. Whatever the browser sent under these names is forged.
  headers.delete(CLIENT_IP_HEADER);
  headers.delete(PROXY_SECRET_HEADER);
  for (const [name, value] of Object.entries(clientIpHeaders(request.headers))) {
    headers.set(name, value);
  }

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const init: RequestInit = {
    method: request.method,
    headers,
    redirect: "manual",
  };

  if (!["GET", "HEAD"].includes(request.method)) {
    init.body = await request.arrayBuffer();
  }

  const backendResponse = await fetch(targetUrl, init);

  const buffer = await backendResponse.arrayBuffer();

  // WHY: Preserve the backend headers so binary downloads keep their original content type.
  const responseHeaders = new Headers(backendResponse.headers);
  // WHY: Remove content-encoding so browsers do not try to decode an already buffered response.
  responseHeaders.delete("content-encoding"); 
  responseHeaders.delete("content-length");

  // WHY: Forward the HttpOnly cookies so the browser receives them. Login and refresh
  // set two cookies; each needs its own header, because a joined value is ambiguous
  // (Expires dates contain commas).
  responseHeaders.delete("set-cookie");
  for (const cookie of backendResponse.headers.getSetCookie()) {
    responseHeaders.append("set-cookie", cookie);
  }

  // WHY: Return the raw bytes unchanged so exported files are not corrupted.
  return new NextResponse(buffer, {
    status: backendResponse.status,
    headers: responseHeaders,
  });
}

type Ctx = { params: Promise<{ path: string[] }> };

export async function GET(request: NextRequest, ctx: Ctx) {
  const { path } = await ctx.params;
  return proxy(request, path);
}
export async function POST(request: NextRequest, ctx: Ctx) {
  const { path } = await ctx.params;
  return proxy(request, path);
}
export async function PUT(request: NextRequest, ctx: Ctx) {
  const { path } = await ctx.params;
  return proxy(request, path);
}
export async function DELETE(request: NextRequest, ctx: Ctx) {
  const { path } = await ctx.params;
  return proxy(request, path);
}
export async function PATCH(request: NextRequest, ctx: Ctx) {
  const { path } = await ctx.params;
  return proxy(request, path);
}

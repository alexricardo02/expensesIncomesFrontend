import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { clientIpHeaders } from '@/lib/proxyHeaders';

function isTokenExpired(token: string): boolean {
  try {
    const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    // Edge requiere el padding '=' exacto para decodificar sin fallar
    const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
    const payload = JSON.parse(atob(base64 + pad));
    return !payload.exp || payload.exp * 1000 < Date.now();
  } catch {
    return true;
  }
}

const REFRESH_TIMEOUT_MS = 8000;
const SESSION_COOKIES = ['auth_token', 'refresh_token'] as const;

function applyToRequest(request: NextRequest, setCookies: string[]) {
  for (const setCookie of setCookies) {
    const pair = setCookie.split(';', 1)[0];
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const raw = pair.slice(eq + 1).trim();
    let value = raw;
    try {
      value = decodeURIComponent(raw);
    } catch {
      // Keep the raw value if it is not valid percent-encoding.
    }
    request.cookies.set(name, value);
  }
}

export async function middleware(request: NextRequest) {
  const authToken = request.cookies.get('auth_token')?.value;
  const refreshToken = request.cookies.get('refresh_token')?.value;
  const isAuthPage = request.nextUrl.pathname.startsWith('/login') || request.nextUrl.pathname.startsWith('/register');

  if (authToken && !isTokenExpired(authToken)) {
    if (isAuthPage) return NextResponse.redirect(new URL('/', request.url));
    return NextResponse.next();
  }
  
  if (!refreshToken) {
    // No session at all.
    if (!isAuthPage) return NextResponse.redirect(new URL('/login', request.url));
    return NextResponse.next();
  }

  let res: Response;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REFRESH_TIMEOUT_MS);
  try {
    res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL}/users/refresh`, {
      method: "POST",
      headers: { Cookie: `refresh_token=${refreshToken}`, ...clientIpHeaders(request.headers) },
      signal: controller.signal,
    });
  } catch (error) {
    // WHY: A timeout or network error means the backend is asleep or down (a Render
    // cold start takes 30-60 s), not that the session is invalid. Keep the cookies.
    console.error("Token refresh failed, backend unreachable:", error);
    return unavailable(request, isAuthPage);
  } finally {
    clearTimeout(timeout);
  }

  if (res.ok) {
    const setCookies = res.headers.getSetCookie();
    // WHY: Server components read the request cookies, not the response ones.
    // Without this, the page rendered by this same request still sees the old token.
    applyToRequest(request, setCookies);
    const response = isAuthPage
      ? NextResponse.redirect(new URL('/', request.url))
      : NextResponse.next({ request: { headers: request.headers } });
    setCookies.forEach((c) => response.headers.append('Set-Cookie', c));
    return response;
  }

  if (res.status === 401 || res.status === 403) {
    // Only an explicit rejection of the refresh token ends the session.
    const response = isAuthPage ? NextResponse.next() : NextResponse.redirect(new URL('/login', request.url));
    for (const name of SESSION_COOKIES) {
      // Same attributes the backend uses, so the browser deletes the right cookie.
      response.cookies.set(name, '', {
        path: '/',
        maxAge: 0,
        expires: new Date(0),
        httpOnly: true,
        secure: true,
        sameSite: 'none',
      });
    }
    return response;
  }

  // 429, 5xx or anything unexpected: the backend cannot answer right now.
  return unavailable(request, isAuthPage);
}

function unavailable(request: NextRequest, isAuthPage: boolean) {
  if (isAuthPage) return NextResponse.next();
  // WHY: Rewrite instead of redirect so the address bar keeps the original URL,
  // which /unavailable reloads once the backend is up.
  return NextResponse.rewrite(new URL('/unavailable', request.url));
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|login|register|forgot-password|reset-password|impressum|datenschutzerklarung|unavailable).*)'],
};
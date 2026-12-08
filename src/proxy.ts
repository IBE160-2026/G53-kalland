import { NextResponse, type NextRequest } from "next/server";
import messages from "../messages/en.json";
// Imported directly (not through the auth index) to keep pg and argon2 out of the proxy bundle.
import { REQUEST_PATH_HEADER } from "@/modules/auth/request-path";

// A URL from an environment variable, or null when it is missing or not a URL with a host.
function urlFromEnv(name: string): URL | null {
  try {
    const url = new URL(process.env[name] ?? "");
    return url.host ? url : null;
  } catch {
    return null;
  }
}

// The server's own name. After a Server Action redirects, Next renders the target page by fetching it from
// itself at __NEXT_PRIVATE_ORIGIN, which `next start` sets to http://localhost:<port>, whatever APP_ORIGIN is.
// Read from there so the two never drift apart; localhost on PORT (also set by `next start`) is the fallback.
// A rebound page always sends the attacker's name, never this one, so accepting it keeps P1 fixed.
function ownHost(): string {
  return urlFromEnv("__NEXT_PRIVATE_ORIGIN")?.host ?? `localhost:${process.env.PORT || "3000"}`;
}

function refuse(message: string): NextResponse {
  return new NextResponse(message, {
    status: 421,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// 1. Answers only requests addressed to APP_ORIGIN's host or the server's own name (pen test P1). Without
//    this, a website that rebinds its own name to 127.0.0.1 (DNS rebinding) is the same origin as the app in
//    the victim's browser, so its script could log in with the demo password and use the app. Its requests
//    carry the attacker's name in Host, which is refused here with 421. X-Forwarded-Host is never trusted, so
//    a reverse proxy in front of the app must pass the original Host on. A missing APP_ORIGIN refuses
//    everything (fail closed).
// 2. Passes the request's path and query on to the guards, which build the Login return-to from it.
//    Display only: this is not a guard, and every page still calls requireStaff()/requireContact() (AD-5).
export function proxy(request: NextRequest) {
  const appOrigin = urlFromEnv("APP_ORIGIN");
  if (!appOrigin) return refuse(messages.errors.unexpected);
  const host = request.headers.get("host")?.toLowerCase();
  if (host !== appOrigin.host && host !== ownHost()) {
    return refuse(messages.errors.wrongHost.replace("{origin}", appOrigin.origin));
  }
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(REQUEST_PATH_HEADER, `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.next({ request: { headers: requestHeaders } });
}

// Left out of the proxy, so also out of the Host check. Each entry is anchored, so a future route that only
// starts with one of these names still goes through the check:
// - static files (a folder), the image endpoint (not used) and the favicon, which are public;
// - api/health, which Docker's health check calls on localhost and which returns no data;
// - the upload route, exactly /api/images/<id>/file: a proxy caps request bodies at 10 MB, and uploads may be
//   50 MB. It refuses any Origin other than APP_ORIGIN itself (assertSameOrigin), which a rebound page cannot
//   send, and its guard needs no return-to, since a Route Handler is never a page to come back to.
export const config = {
  matcher: ["/((?!_next/static/|_next/image$|favicon\\.ico$|api/health$|api/images/[^/]+/file$).*)"],
};

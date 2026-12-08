import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/en.json";
import { REQUEST_PATH_HEADER } from "@/modules/auth/request-path";
import { config, proxy } from "./proxy";

// A request as the server receives it: the URL is what Next builds, the Host header is what the client sent.
function requestWithHost(host: string | null, path = "/library?q=fjord"): NextRequest {
  const headers = new Headers();
  if (host !== null) headers.set("host", host);
  return new NextRequest(`http://localhost:3000${path}`, { headers });
}

const WRONG_HOST = messages.errors.wrongHost.replace("{origin}", "http://localhost:3000");

// `next start` sets __NEXT_PRIVATE_ORIGIN and PORT; tests start without them, so the server's own name is
// the fallback, localhost:3000.
beforeEach(() => {
  vi.stubEnv("__NEXT_PRIVATE_ORIGIN", undefined);
  vi.stubEnv("PORT", undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("proxy: the Host check (pen test P1, DNS rebinding)", () => {
  it.each(["localhost:3000", "LOCALHOST:3000"])("passes a request for APP_ORIGIN's host (%s) on with its path", (host) => {
    vi.stubEnv("APP_ORIGIN", "http://localhost:3000");
    const response = proxy(requestWithHost(host));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get(`x-middleware-request-${REQUEST_PATH_HEADER}`)).toBe("/library?q=fjord");
  });

  it.each([
    ["a rebound attacker name", "rebind.evil.example:3000"],
    ["the attacker name on APP_ORIGIN's port", "evil.example:3000"],
    ["127.0.0.1 when APP_ORIGIN says localhost", "127.0.0.1:3000"],
    ["the right name on another port", "localhost:3001"],
    ["the right name without the port", "localhost"],
    ["APP_ORIGIN's host as a prefix", "localhost:3000.evil.example"],
    ["an empty Host", ""],
  ])("refuses %s with 421 and names the app's address", async (_case, host) => {
    vi.stubEnv("APP_ORIGIN", "http://localhost:3000");
    const response = proxy(requestWithHost(host));
    expect(response.status).toBe(421);
    expect(response.headers.get("x-middleware-next")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe(WRONG_HOST);
  });

  it("refuses a request with no Host header", () => {
    vi.stubEnv("APP_ORIGIN", "http://localhost:3000");
    expect(proxy(requestWithHost(null)).status).toBe(421);
  });

  it("never trusts X-Forwarded-Host", () => {
    vi.stubEnv("APP_ORIGIN", "http://localhost:3000");
    const request = requestWithHost("evil.example:3000");
    request.headers.set("x-forwarded-host", "localhost:3000");
    expect(proxy(request).status).toBe(421);
  });

  it("matches an APP_ORIGIN with no port, as a browser sends it", () => {
    vi.stubEnv("APP_ORIGIN", "https://dam.agency.example");
    expect(proxy(requestWithHost("dam.agency.example")).status).toBe(200);
    expect(proxy(requestWithHost("dam.agency.example:443")).status).toBe(421);
  });

  it("follows APP_ORIGIN, as the e2e stack sets it", () => {
    vi.stubEnv("APP_ORIGIN", "http://app-test:3000");
    expect(proxy(requestWithHost("app-test:3000")).status).toBe(200);
    expect(proxy(requestWithHost("127.0.0.1:3000")).status).toBe(421);
  });

  // After a redirecting Server Action, Next fetches the target page from itself at localhost:<PORT>.
  it("accepts the server's own name, localhost on its port, whatever APP_ORIGIN is", () => {
    vi.stubEnv("APP_ORIGIN", "http://app-test:3000");
    expect(proxy(requestWithHost("localhost:3000")).status).toBe(200);
    expect(proxy(requestWithHost("localhost:3001")).status).toBe(421);
    vi.stubEnv("PORT", "4000");
    expect(proxy(requestWithHost("localhost:4000")).status).toBe(200);
    expect(proxy(requestWithHost("localhost:3000")).status).toBe(421);
  });

  it("takes the server's own name from __NEXT_PRIVATE_ORIGIN when `next start` set it", () => {
    vi.stubEnv("APP_ORIGIN", "http://app-test:3000");
    vi.stubEnv("__NEXT_PRIVATE_ORIGIN", "http://localhost:3005");
    expect(proxy(requestWithHost("localhost:3005")).status).toBe(200);
    expect(proxy(requestWithHost("localhost:3000")).status).toBe(421);
  });

  it.each([["missing", undefined], ["not a URL", "localhost:3000"]])("refuses everything when APP_ORIGIN is %s", async (_case, value) => {
    vi.stubEnv("APP_ORIGIN", value);
    const response = proxy(requestWithHost("localhost:3000"));
    expect(response.status).toBe(421);
    expect(await response.text()).toBe(messages.errors.unexpected);
  });
});

// Matched the way Next matches the proxy's config, through its own testing helper.
describe("proxy matcher", () => {
  const matches = (path: string) => unstable_doesMiddlewareMatch({ config, url: `http://localhost:3000${path}` });

  it.each([
    "/",
    "/login",
    "/library",
    "/setup/abc",
    "/api/images/0b7f0d5e-8c1a-4a57-9a43-0f3c2e9b1a77/staff-copy",
    "/api/images/zip",
    "/api/healthz",
    "/api/health/x",
    "/favicon.ico.x",
    "/_next/imagex",
  ])("puts %s through the Host check", (path) => expect(matches(path)).toBe(true));

  it.each(["/api/health", "/api/images/0b7f0d5e-8c1a-4a57-9a43-0f3c2e9b1a77/file", "/_next/static/chunks/main.js", "/_next/image", "/favicon.ico"])(
    "leaves %s out",
    (path) => expect(matches(path)).toBe(false),
  );
});

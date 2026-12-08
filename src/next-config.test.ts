import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { expect, it } from "vitest";
import nextConfig from "../next.config";

// The security headers (security review S3) go on every response: pages, the setup page, Route Handlers and
// static files. Each source is matched the way Next matches a custom header's source (strict, as its router
// builds it in server/lib/router-utils/filesystem.ts).
it.each(["/", "/library", "/clients/0b7f0d5e-8c1a-4a57-9a43-0f3c2e9b1a77", "/settings", "/setup/abc", "/login?returnTo=/library", "/api/images/zip", "/_next/static/chunks/main.js"])(
  "sends the anti-framing and other security headers on %s",
  async (path) => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const pathname = path.split("?")[0];
    const headers = rules.filter((rule) => getPathMatch(rule.source, { strict: true, removeUnnamedParams: true })(pathname) !== false).flatMap((rule) => rule.headers);
    expect(Object.fromEntries(headers.map(({ key, value }) => [key, value]))).toEqual({
      "Content-Security-Policy": "frame-ancestors 'none'",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Content-Type-Options": "nosniff",
    });
  },
);

// Pen test P5: responses do not name the framework.
it("does not send X-Powered-By", () => {
  expect(nextConfig.poweredByHeader).toBe(false);
});

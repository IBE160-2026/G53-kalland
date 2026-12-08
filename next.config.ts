import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Sent on every response (security review S3): no other site may frame the app, so a staff action such as
// Deactivate cannot be clickjacked; the referrer leaves only the origin across sites; and the browser never
// guesses a content type. The setup page's own `referrer: "no-referrer"` meta tag still applies there.
export const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
];

const nextConfig: NextConfig = {
  // No "X-Powered-By: Next.js" on responses (pen test P5): it tells an attacker which framework to target.
  poweredByHeader: false,
  // Native modules run in Node, not in the bundle (AD-24). Next already externalises pg, pino and @node-rs/argon2.
  serverExternalPackages: ["exiftool-vendored", "sharp"],
  // CLAUDE.md is this repo's agent guide; stop `next dev` from writing AGENTS.md into the root.
  agentRules: false,
  // forbidden() and forbidden.tsx for a contact on a staff route, and vice versa (AD-5).
  experimental: { authInterrupts: true },
  // Setup-link tokens are in the path; the dev request log must never print them (AD-5, Conventions: Logging).
  logging: { incomingRequests: { ignore: [/\/setup\//] } },
  async headers() {
    // "/(.*)", not "/:path*": Next's strict matcher does not match "/" with "/:path*".
    return [{ source: "/(.*)", headers: SECURITY_HEADERS }];
  },
};

export default createNextIntlPlugin()(nextConfig);

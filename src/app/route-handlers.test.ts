import { describe, expect, it } from "vitest";
import { appFiles, firstGuard, requiredGuards, valueExports } from "@/test/guard-source";

// Every Route Handler guards itself (AD-5, Story 2.4), read from the source of every route.ts/route.tsx
// under src/app: each exported HTTP method's first statement awaits the guard of its route group
// (requireStaff() under (staff), requireContact() under (client), any guard elsewhere), unless it is
// public below. The e2e role-separation test then calls the staff ones as a contact.

const HTTP_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];

// Route segment config a route file may export as a plain value.
const SEGMENT_CONFIG = ["dynamic", "dynamicParams", "revalidate", "fetchCache", "runtime", "preferredRegion", "maxDuration"];

// "<file relative to src/app>#<method>": why it has no guard.
const PUBLIC_ROUTES: Record<string, string> = {
  "api/health/route.ts#GET": "the Compose healthcheck; answers only whether the database is up",
};

const routes = appFiles(/^route\.tsx?$/);

const problems = routes.flatMap(({ relative, source }) =>
  valueExports(source).flatMap((entry) => {
    const key = `${relative}#${entry.name}`;
    if (SEGMENT_CONFIG.includes(entry.name) && entry.isConst) return [];
    if (!HTTP_METHODS.includes(entry.name)) return [`${key} is not an HTTP method or route segment config`];
    if (key in PUBLIC_ROUTES) return [];
    const guard = firstGuard(entry.body);
    return guard && requiredGuards(relative).includes(guard) ? [] : [`${key} does not await its group's guard first`];
  }),
);

describe("Route Handlers start with their route group's guard (AD-5, Story 2.4)", () => {
  it("finds the Route Handlers of the app", () => {
    const files = routes.map((route) => route.relative);
    for (const known of ["api/health/route.ts", "api/images/[id]/file/route.ts", "api/images/[id]/thumbnail/route.ts"]) {
      expect(files).toContain(known);
    }
  });

  it("every exported method awaits its group's guard first, except the public ones, and nothing else is exported", () => {
    expect(problems).toEqual([]);
  });

  it("lists only public routes that exist and give a reason", () => {
    const keys = routes.flatMap(({ relative, source }) => valueExports(source).map((entry) => `${relative}#${entry.name}`));
    for (const [key, reason] of Object.entries(PUBLIC_ROUTES)) {
      expect(keys, key).toContain(key);
      expect(reason.length).toBeGreaterThan(10);
    }
  });
});

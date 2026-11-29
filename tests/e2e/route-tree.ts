import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Reads the App Router tree in src/app as text, never importing it (Story 2.4), so the guard tests find
// every staff page, staff Route Handler and client page themselves instead of keeping a list by hand.
// The e2e image holds a copy of src/app for this (Dockerfile).

export const APP_DIR = fileURLToPath(new URL("../../src/app", import.meta.url));

export const HTTP_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

// A route as its URL pattern, e.g. "/clients/[id]/edit": route groups "(x)" are left out of the URL.
export type RouteEntry = { pattern: string; file: string };

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    // Private folders ("_x") are never routes.
    if (entry.isDirectory()) return entry.name.startsWith("_") ? [] : walk(full);
    return [full];
  });
}

function patternOf(file: string): string {
  const segments = path
    .relative(APP_DIR, path.dirname(file))
    .split(path.sep)
    .filter((segment) => segment !== "" && !/^\(.*\)$/.test(segment));
  return `/${segments.join("/")}`;
}

const PAGE_FILE = /^page\.(tsx|ts|jsx|js)$/;
const ROUTE_FILE = /^route\.(ts|tsx|js)$/;

function entries(under: string, fileName: RegExp): RouteEntry[] {
  return walk(path.join(APP_DIR, under))
    .filter((file) => fileName.test(path.basename(file)))
    .map((file) => ({ pattern: patternOf(file), file: path.relative(APP_DIR, file) }))
    .sort((a, b) => a.pattern.localeCompare(b.pattern));
}

// Every page file (page.tsx, .ts, .jsx or .js) under (staff).
export function staffPages(): RouteEntry[] {
  return entries("(staff)", PAGE_FILE);
}

// Every page file under (client).
export function clientPages(): RouteEntry[] {
  return entries("(client)", PAGE_FILE);
}

// Every route file (route.ts, .tsx or .js) whose source calls requireStaff(), with the HTTP methods it
// exports. That every route file guards itself is checked statically (src/app/route-handlers.test.ts).
export function staffRouteHandlers(): (RouteEntry & { methods: HttpMethod[] })[] {
  return entries("", ROUTE_FILE).flatMap((entry) => {
    const source = readFileSync(path.join(APP_DIR, entry.file), "utf8");
    if (!source.includes("requireStaff(")) return [];
    const methods = HTTP_METHODS.filter((method) =>
      new RegExp(`export\\s+(async\\s+function\\s+|function\\s+|const\\s+)${method}\\b`).test(source),
    );
    return [{ ...entry, methods }];
  });
}

// The dynamic segment names of a pattern: "[id]", "[...slug]" and "[[...slug]]" all give their name.
export function segmentNames(pattern: string): string[] {
  return [...pattern.matchAll(/\[\[?(?:\.\.\.)?([^\]]+)\]?\]/g)].map((match) => match[1]);
}

// The URL of a pattern with each dynamic segment replaced from `values`. Throws naming the first
// segment that has no test value.
export function fill(pattern: string, values: Record<string, string>): string {
  return pattern.replace(/\[\[?(?:\.\.\.)?([^\]]+)\]?\]/g, (_segment, name: string) => {
    if (!(name in values)) throw new Error(`The dynamic segment [${name}] in ${pattern} has no test value: add one to the role-separation test.`);
    return values[name];
  });
}

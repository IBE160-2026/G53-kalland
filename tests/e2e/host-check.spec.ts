import { request as httpRequest } from "node:http";
import { expect, test } from "@playwright/test";
import { message } from "./messages.ts";

// DNS rebinding (pen test P1): a page that rebinds its own name to the app's address sends that name in Host.
// The running app refuses it before any page, action or file is reached. A browser cannot set Host, so these
// requests go out through node:http to the app's real address with a forged Host header.
// Runs in the "app" project.

const appOrigin = new URL(process.env.APP_ORIGIN ?? "http://localhost:3000");

type Answer = { status: number; body: string; headers: Record<string, string | string[] | undefined> };

function send(method: string, path: string, headers: Record<string, string>): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ hostname: appOrigin.hostname, port: appOrigin.port, method, path, headers }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body, headers: res.headers }));
    });
    req.on("error", reject);
    req.end();
  });
}

const REBOUND = { Host: "rebind.evil.example:3000", Origin: "http://rebind.evil.example:3000" };

test("a request with a rebound Host is refused with 421 on pages, login and files", async () => {
  for (const [method, path] of [
    ["GET", "/login"],
    ["POST", "/login"],
    ["GET", "/library"],
    ["GET", "/setup/abc"],
    ["POST", "/api/images/zip"],
  ]) {
    const answer = await send(method, path, REBOUND);
    expect(answer.status, `${method} ${path}`).toBe(421);
    expect(answer.body).toBe(message("errors.wrongHost", { origin: appOrigin.origin }));
  }
  const forwarded = await send("GET", "/login", { ...REBOUND, "X-Forwarded-Host": appOrigin.host });
  expect(forwarded.status).toBe(421);
});

test("the app's own address still works, and no response names the framework (P5)", async () => {
  const answer = await send("GET", "/login", { Host: appOrigin.host });
  expect(answer.status).toBe(200);
  expect(answer.headers["x-powered-by"]).toBeUndefined();
});

// A Server Action that redirects (Log out) still lands on its page: Next renders it by fetching it from itself
// on localhost, which the Host check lets through. Covered by the Log out tests in shell.spec.ts, which failed
// before the server's own name was accepted.

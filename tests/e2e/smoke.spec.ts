import { expect, test } from "@playwright/test";

test("the health endpoint reports ok", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

test("the root page sends a visitor without a session to Login", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { level: 1, name: "Log in" })).toBeVisible();
});

// Security review S3: every response, a page, a Route Handler and a static file, forbids framing and sends
// the other security headers.
test("a page, a Route Handler and a static file all send the security headers", async ({ page, request }) => {
  await page.goto("/login");
  const asset = await page.locator('script[src^="/_next/static/"]').first().getAttribute("src");
  expect(asset).toBeTruthy();
  for (const path of ["/login", "/api/health", asset!]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers(), path).toMatchObject({
      "content-security-policy": "frame-ancestors 'none'",
      "x-frame-options": "DENY",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-content-type-options": "nosniff",
    });
  }
});

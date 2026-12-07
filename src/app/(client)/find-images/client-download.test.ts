import { describe, expect, it } from "vitest";
import { fetchClientCopy, fetchClientZip, filenameFromDisposition } from "./client-download";

// The panel's Download outcome per answer (Story 5.2): a saved file only for a complete 200.

function answer(status: number, body: BodyInit | null, headers: Record<string, string> = {}): typeof fetch {
  return async () => new Response(body, { status, headers });
}

describe("filenameFromDisposition", () => {
  it("prefers the UTF-8 name, falls back to the ASCII one, and is null without either", () => {
    expect(filenameFromDisposition(`attachment; filename="Brygge p_ kaia.jpg"; filename*=UTF-8''Brygge%20p%C3%A5%20kaia.jpg`)).toBe(
      "Brygge på kaia.jpg",
    );
    expect(filenameFromDisposition(`attachment; filename="harbour.png"`)).toBe("harbour.png");
    expect(filenameFromDisposition(`attachment; filename="harbour.png"; filename*=UTF-8''%E0%A4%A`)).toBe("harbour.png");
    expect(filenameFromDisposition("attachment")).toBeNull();
    expect(filenameFromDisposition(null)).toBeNull();
  });
});

describe("fetchClientCopy", () => {
  it("POSTs to the image's client-copy route and returns the file under the server's name", async () => {
    let called: { url: string; method?: string; redirect?: string } | null = null;
    const fetchFn: typeof fetch = async (url, init) => {
      called = { url: String(url), method: init?.method, redirect: init?.redirect };
      return new Response("bytes", {
        status: 200,
        headers: { "Content-Type": "image/jpeg", "Content-Disposition": `attachment; filename="harbour.jpg"` },
      });
    };
    const result = await fetchClientCopy("abc", fetchFn);
    expect(called).toEqual({ url: "/api/images/abc/client-copy", method: "POST", redirect: "manual" });
    expect(result.ok && result.filename).toBe("harbour.jpg");
    expect(result.ok && (await result.blob.text())).toBe("bytes");
  });

  it("gives notFound for 404, busy for 409, failed for any other error status or a network error, and saves nothing", async () => {
    expect(await fetchClientCopy("abc", answer(404, JSON.stringify({ error: "errors.notFound" })))).toEqual({ ok: false, error: "notFound" });
    expect(await fetchClientCopy("abc", answer(409, JSON.stringify({ error: "errors.downloadBusy" })))).toEqual({ ok: false, error: "busy" });
    for (const status of [403, 500]) {
      expect(await fetchClientCopy("abc", answer(status, JSON.stringify({ error: "errors.unexpected" })))).toEqual({ ok: false, error: "failed" });
    }
    const offline: typeof fetch = async () => {
      throw new TypeError("Failed to fetch");
    };
    expect(await fetchClientCopy("abc", offline)).toEqual({ ok: false, error: "failed" });
  });

  it("fails on a redirect to Login (an expired session or a deactivated contact), never saving the page", async () => {
    // A manual redirect reaches the page as an opaque redirect: status 0, not ok.
    const redirected: typeof fetch = async () => ({ ok: false, status: 0, type: "opaqueredirect", headers: new Headers() }) as Response;
    expect(await fetchClientCopy("abc", redirected)).toEqual({ ok: false, error: "failed" });
  });

  it("fails on a 200 whose body is not an image", async () => {
    const html = answer(200, "<!doctype html><title>Log in</title>", { "Content-Type": "text/html; charset=utf-8" });
    expect(await fetchClientCopy("abc", html)).toEqual({ ok: false, error: "failed" });
    expect(await fetchClientCopy("abc", answer(200, "bytes"))).toEqual({ ok: false, error: "failed" });
  });
});

describe("fetchClientZip (Story 5.8)", () => {
  it("POSTs the ids as JSON to the ZIP route and returns the ZIP under the server's name", async () => {
    let called: { url: string; method?: string; redirect?: string; body?: unknown; type?: string | null } | null = null;
    const fetchFn: typeof fetch = async (url, init) => {
      called = {
        url: String(url),
        method: init?.method,
        redirect: init?.redirect,
        body: JSON.parse(String(init?.body)),
        type: new Headers(init?.headers).get("content-type"),
      };
      return new Response("PK", {
        status: 200,
        headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="images.zip"` },
      });
    };
    const result = await fetchClientZip(["a", "b"], fetchFn);
    expect(called).toEqual({ url: "/api/images/zip", method: "POST", redirect: "manual", body: { imageIds: ["a", "b"] }, type: "application/json" });
    expect(result.ok && result.filename).toBe("images.zip");
    expect(result.ok && (await result.blob.text())).toBe("PK");
  });

  it("names the file images.zip when the server gave no name", async () => {
    const result = await fetchClientZip(["a", "b"], answer(200, "PK", { "Content-Type": "application/zip" }));
    expect(result.ok && result.filename).toBe("images.zip");
  });

  it("gives notFound for 404, busy for 409, failed for any other error status or a network error", async () => {
    expect(await fetchClientZip(["a", "b"], answer(404, JSON.stringify({ error: "errors.notFound" })))).toEqual({ ok: false, error: "notFound" });
    expect(await fetchClientZip(["a", "b"], answer(409, JSON.stringify({ error: "errors.downloadBusy" })))).toEqual({ ok: false, error: "busy" });
    for (const status of [403, 422, 500]) {
      expect(await fetchClientZip(["a", "b"], answer(status, JSON.stringify({ error: "errors.unexpected" })))).toEqual({ ok: false, error: "failed" });
    }
    const offline: typeof fetch = async () => {
      throw new TypeError("Failed to fetch");
    };
    expect(await fetchClientZip(["a", "b"], offline)).toEqual({ ok: false, error: "failed" });
  });

  it("fails on a redirect to Login and on a 200 that is not a ZIP, never saving the page", async () => {
    const redirected: typeof fetch = async () => ({ ok: false, status: 0, type: "opaqueredirect", headers: new Headers() }) as Response;
    expect(await fetchClientZip(["a", "b"], redirected)).toEqual({ ok: false, error: "failed" });
    const html = answer(200, "<!doctype html><title>Log in</title>", { "Content-Type": "text/html; charset=utf-8" });
    expect(await fetchClientZip(["a", "b"], html)).toEqual({ ok: false, error: "failed" });
    expect(await fetchClientZip(["a", "b"], answer(200, "PK", { "Content-Type": "image/jpeg" }))).toEqual({ ok: false, error: "failed" });
  });
});

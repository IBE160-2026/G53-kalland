import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../../../messages/en.json";
import { SidebarProvider } from "@/app/_components/shell/sidebar";
import type { Actor } from "@/modules/auth";
import { ClientBrowse } from "./client-browse";

// The real ClientBrowse body for a client with no own images (I/O matrix "No own images"): the shared
// databases' fixture clients all own images, so the lists are mocked here; the query parsing is real.
vi.mock("@/modules/access", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/access")>()),
  listClientImages: vi.fn(),
  countOwnImages: vi.fn(),
  getClientImage: vi.fn(),
}));
// The test actor is not a stored user, so its captions choice is the default.
vi.mock("@/modules/accounts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/accounts")>()),
  getShowCaptions: vi.fn(async () => true),
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace?: string) => createTranslator({ locale: "en", messages, namespace: namespace as never }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  notFound: () => {
    throw new Error("notFound");
  },
}));

const access = await import("@/modules/access");
const actor: Actor = { userId: crypto.randomUUID(), role: "contact", clientId: crypto.randomUUID() };

async function render(params: Record<string, string>): Promise<string> {
  const body = await ClientBrowse({ actor, base: "/my-images", params });
  return renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      // The children come as the third argument, which createElement's types do not count.
      { locale: "en", messages, timeZone: "UTC" } as unknown as ComponentProps<typeof NextIntlClientProvider>,
      createElement(SidebarProvider, {} as ComponentProps<typeof SidebarProvider>, body),
    ),
  );
}

beforeEach(() => {
  vi.mocked(access.listClientImages).mockResolvedValue({ items: [], total: 0, page: 1, pageCount: 1 });
  vi.mocked(access.countOwnImages).mockResolvedValue(0);
});

describe("My images with no own images", () => {
  it("with no search or filters says so and links to Find images, with no Clear filters", async () => {
    const html = await render({});
    expect(html).toContain(messages.myImages.empty);
    expect(html).toMatch(/<a [^>]*href="\/find-images"[^>]*>Find images<\/a>/);
    expect(html).not.toContain("Clear filters");
    expect(html).not.toContain(messages.client.noMatch);
    expect(html).toMatch(/<p class="own-count"><span>You have no images of your own yet\.<\/span><\/p>/);
    // The list asked for own images only.
    expect(access.listClientImages).toHaveBeenCalledWith(actor, { page: 1, q: "", filters: { price: [], own: true } });
  });

  it("with a filter that matches nothing shows the no-match text and Clear filters back to the plain page", async () => {
    const html = await render({ price: "paid" });
    expect(html).toContain(messages.client.noMatch);
    expect(html).toMatch(/<a [^>]*href="\/my-images"[^>]*>Clear filters<\/a>/);
    expect(html).not.toContain(messages.myImages.empty);
    expect(html).toMatch(/<a [^>]*href="\/my-images"[^>]*aria-label="Remove filter: Paid"|<a [^>]*aria-label="Remove filter: Paid"[^>]*href="\/my-images"/);
    expect(access.listClientImages).toHaveBeenCalledWith(actor, { page: 1, q: "", filters: { price: ["paid"], own: true } });
  });

  it("ignores an own param: no Only my images chip, and the list is still own only", async () => {
    const html = await render({ own: "1" });
    expect(html).not.toContain("Remove filter: Only my images");
    expect(html).toContain(messages.myImages.empty);
    expect(access.listClientImages).toHaveBeenCalledWith(actor, { page: 1, q: "", filters: { price: [], own: true } });
  });
});

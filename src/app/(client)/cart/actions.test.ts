import { revalidatePath } from "next/cache";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { fixtureUsers } from "@/db/seed/fixture";
import { login, type Actor } from "@/modules/auth";
import { SESSION_COOKIE } from "@/modules/auth/cookies";
import { listCart } from "@/modules/licences";
import { createTestContact, FACTORY_PASSWORD } from "@/test/factories";
import { createLibraryImage } from "@/test/library-images";
import { loginAs } from "@/test/login-as";
import { addToCartAction, removeFromCartAction } from "./actions";

// The request the guard sees, as in checkout/actions.test.ts.
const request = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (request.cookies.has(name) ? { name, value: request.cookies.get(name) } : undefined),
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
  forbidden: () => {
    throw new Error("forbidden");
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

let ida: Actor;
let contact: Actor;

beforeAll(async () => {
  ida = (await loginAs(fixtureUsers.ida)).actor;
  const { email } = await createTestContact();
  const session = await login(email, FACTORY_PASSWORD);
  contact = session.actor;
  request.cookies.set(SESSION_COOKIE, session.token);
});

async function image(state: { visibility?: "internal" | "public"; priceTier?: "free" | "paid" } = {}): Promise<string> {
  return createLibraryImage(ida, { status: "published", visibility: "public", priceTier: "paid", title: "Cart action", publishedAt: new Date(), ...state });
}

describe("addToCartAction and removeFromCartAction", () => {
  it("add a buyable image to the session contact's cart and remove it, reloading the layout's data", async () => {
    const imageId = await image();
    expect(await addToCartAction(imageId)).toEqual({});
    expect((await listCart(contact)).map((line) => line.imageId)).toContain(imageId);
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
    expect(await removeFromCartAction(imageId)).toEqual({});
    expect((await listCart(contact)).map((line) => line.imageId)).not.toContain(imageId);
  });

  it("refuse an id that is not a UUID with errors.validation", async () => {
    expect(await addToCartAction("nope")).toEqual({ error: "errors.validation" });
    expect(await removeFromCartAction("nope")).toEqual({ error: "errors.validation" });
  });

  it("give the module's message for a free image (S7) and for one the client cannot see, and store nothing", async () => {
    const before = await listCart(contact);
    expect(await addToCartAction(await image({ priceTier: "free" }))).toEqual({ error: "cart.notBuyable" });
    expect(await addToCartAction(await image({ visibility: "internal" }))).toEqual({ error: "errors.notFound" });
    expect(await listCart(contact)).toEqual(before);
  });
});

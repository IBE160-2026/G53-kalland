import { Forbidden } from "@/modules/shared/errors";

// Who is acting. A contact's clientId comes only from here, never from input (AD-5).
export type Actor =
  | { userId: string; role: "staff"; clientId?: undefined }
  | { userId: string; role: "contact"; clientId: string };

export function assertStaff(actor: Actor): asserts actor is Extract<Actor, { role: "staff" }> {
  if (actor.role !== "staff") throw new Forbidden();
}

export function assertContact(actor: Actor): asserts actor is Extract<Actor, { role: "contact" }> {
  if (actor.role !== "contact") throw new Forbidden();
}

export const LOGIN_PATH = "/login";

// Reads only the role: it picks a path and asserts nothing, so it takes no whole Actor (Story 2.4).
export function landingPathFor({ role }: Pick<Actor, "role">): string {
  return role === "staff" ? "/library" : "/my-images";
}

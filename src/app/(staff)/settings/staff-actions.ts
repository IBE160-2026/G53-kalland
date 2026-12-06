"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import {
  createStaffUser,
  newStaffSetupLink,
  setStaffStatus,
  STAFF_EMAIL_TAKEN,
  STAFF_FIELD_ERRORS,
  updateStaffUser,
} from "@/modules/accounts";
import { requireStaff, type SetupLink } from "@/modules/auth";
import { toFormState, type FormState } from "@/modules/shared/errors";
import { personForm, personValuesOf, viewOf, type PersonFormState, type SetupLinkState } from "../person-input";

// Settings → Staff users (Story 2.6, FR-3, FR-4, FR-5), the same way as contacts (contact-actions.ts).

const { parse, stateOf } = personForm(STAFF_FIELD_ERRORS, STAFF_EMAIL_TAKEN);

// Add staff user. The user and their first setup link are made in one transaction; the form then shows
// the link, since the app sends no email. A double submit creates one user: the second is refused as a
// duplicate email.
export async function createStaffUserAction(_previous: PersonFormState, formData: FormData): Promise<PersonFormState> {
  const actor = await requireStaff();
  const result = parse(personValuesOf(formData));
  if ("state" in result) return result.state;

  let link: SetupLink;
  try {
    ({ link } = await getDb().transaction((tx) => createStaffUser(tx, actor, result.input)));
  } catch (error) {
    return stateOf(error);
  }
  revalidatePath("/settings");
  return { created: { name: result.input.name, link: viewOf(link) } };
}

// Edit staff user, bound to the user's id. A contact's id is not found.
export async function updateStaffUserAction(userId: string, _previous: PersonFormState, formData: FormData): Promise<PersonFormState> {
  const actor = await requireStaff();
  const id = z.uuid().safeParse(userId);
  if (!id.success) return { error: "errors.notFound" };
  const result = parse(personValuesOf(formData));
  if ("state" in result) return result.state;

  try {
    await updateStaffUser(getDb(), actor, id.data, result.input);
  } catch (error) {
    return stateOf(error);
  }
  revalidatePath("/settings");
  redirect("/settings");
}

const statusInput = z.object({ userId: z.uuid(), status: z.enum(["active", "inactive"]) });

// Deactivate / Reactivate (FR-5). A deactivated staff user's sessions end and their next request is
// refused; the last active staff user is refused with a plain message (S9).
export async function setStaffStatusAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireStaff();
  const parsed = statusInput.safeParse({ userId: formData.get("userId"), status: formData.get("status") });
  if (!parsed.success) return { error: "errors.validation" };
  try {
    await setStaffStatus(getDb(), actor, parsed.data.userId, parsed.data.status);
  } catch (error) {
    return toFormState(error);
  }
  revalidatePath("/settings");
  return {};
}

// New setup link (FR-4), for a first password or a reset. It cancels the user's earlier unused links.
export async function newStaffSetupLinkAction(_previous: SetupLinkState, formData: FormData): Promise<SetupLinkState> {
  const actor = await requireStaff();
  const parsed = z.uuid().safeParse(formData.get("userId"));
  if (!parsed.success) return { error: "errors.validation" };
  try {
    return { link: viewOf(await newStaffSetupLink(getDb(), actor, parsed.data)) };
  } catch (error) {
    return toFormState(error);
  }
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import {
  CONTACT_EMAIL_TAKEN,
  CONTACT_FIELD_ERRORS,
  createContact,
  getContactForStaff,
  newContactSetupLink,
  setContactStatus,
  updateContact,
} from "@/modules/accounts";
import { requireStaff, type SetupLink } from "@/modules/auth";
import { toFormState, type FormState } from "@/modules/shared/errors";
import { personForm, personValuesOf, viewOf, type PersonFormState, type SetupLinkState } from "../person-input";

// What the contact form shows after a save (see PersonFormState).
export type ContactFormState = PersonFormState;

const { parse, stateOf } = personForm(CONTACT_FIELD_ERRORS, CONTACT_EMAIL_TAKEN);

// The Add contact form (FR-2, FR-4), bound to the client's id. The contact and its first setup link are
// made in one transaction; the form then shows the link instead of redirecting, since the app sends no
// email. The unique email is the natural key, so a double submit creates one contact and the second is
// refused as a duplicate email.
export async function createContactAction(
  clientId: string,
  _previous: ContactFormState,
  formData: FormData,
): Promise<ContactFormState> {
  const actor = await requireStaff();
  const id = z.uuid().safeParse(clientId);
  if (!id.success) return { error: "errors.notFound" };
  const result = parse(personValuesOf(formData));
  if ("state" in result) return result.state;

  let link: SetupLink;
  try {
    ({ link } = await getDb().transaction((tx) => createContact(tx, actor, id.data, result.input)));
  } catch (error) {
    return stateOf(error);
  }
  revalidatePath("/clients", "layout");
  return { created: { name: result.input.name, link: viewOf(link) } };
}

// The Edit contact form (FR-2), bound to the client's and the contact's id. A contact of another client
// is not found, so a mismatched pair never edits it.
export async function updateContactAction(
  clientId: string,
  contactId: string,
  _previous: ContactFormState,
  formData: FormData,
): Promise<ContactFormState> {
  const actor = await requireStaff();
  const ids = z.object({ clientId: z.uuid(), contactId: z.uuid() }).safeParse({ clientId, contactId });
  if (!ids.success) return { error: "errors.notFound" };
  const result = parse(personValuesOf(formData));
  if ("state" in result) return result.state;

  try {
    const contact = await getContactForStaff(actor, ids.data.contactId);
    if (contact.clientId !== ids.data.clientId) return { error: "errors.notFound" };
    await updateContact(getDb(), actor, ids.data.contactId, result.input);
  } catch (error) {
    return stateOf(error);
  }
  revalidatePath("/clients", "layout");
  redirect(`/clients/${ids.data.clientId}`);
}

const statusInput = z.object({ contactId: z.uuid(), status: z.enum(["active", "inactive"]) });

// Deactivate / Reactivate (FR-5). A deactivated contact is refused on their next request (S1).
export async function setContactStatusAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requireStaff();
  const parsed = statusInput.safeParse({ contactId: formData.get("contactId"), status: formData.get("status") });
  if (!parsed.success) return { error: "errors.validation" };
  try {
    await setContactStatus(getDb(), actor, parsed.data.contactId, parsed.data.status);
  } catch (error) {
    return toFormState(error);
  }
  revalidatePath("/clients", "layout");
  return {};
}

// New setup link (FR-4), for a first password or a reset. It cancels the contact's earlier unused links.
export async function newSetupLinkAction(_previous: SetupLinkState, formData: FormData): Promise<SetupLinkState> {
  const actor = await requireStaff();
  const parsed = z.uuid().safeParse(formData.get("contactId"));
  if (!parsed.success) return { error: "errors.validation" };
  try {
    return { link: viewOf(await newContactSetupLink(getDb(), actor, parsed.data)) };
  } catch (error) {
    return toFormState(error);
  }
}

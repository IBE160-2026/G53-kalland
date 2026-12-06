import { z } from "zod";
import { CONTACT_NAME_MAX, EMAIL_MAX, isValidPhone, type ContactField, type ContactInput } from "@/modules/accounts";
import type { SetupLink } from "@/modules/auth";
import { Validation, toFormState, type FormState } from "@/modules/shared/errors";
import { formatOsloDateTime } from "@/modules/shared/time";

// The form helpers shared by the contact and staff-user actions (Stories 2.2, 2.6): both forms take a
// name, an email and an optional phone, and differ only in their message keys. Not a "use server" file,
// so nothing here becomes a Server Action.

export type PersonInput = ContactInput;
export type PersonField = ContactField;

// A setup link as the staff page shows it: the URL to copy and when it expires, in Oslo time.
export type SetupLinkView = { url: string; expires: string };

// What a person form shows after a save: each field's inline error when it was refused (the form keeps
// its own values), or the new user's name and setup link when one was added.
export type PersonFormState = FormState & {
  fieldErrors?: Partial<Record<PersonField, string>>;
  created?: { name: string; link: SetupLinkView };
};

export type SetupLinkState = FormState & { link?: SetupLinkView };

export function viewOf(link: SetupLink): SetupLinkView {
  return { url: link.url, expires: formatOsloDateTime(link.expiresAt) };
}

const personInput = z.object({
  name: z.string().trim().min(1).max(CONTACT_NAME_MAX),
  email: z.string().trim().toLowerCase().max(EMAIL_MAX).pipe(z.email()),
  phone: z
    .string()
    .trim()
    .refine((value) => value === "" || isValidPhone(value)),
});

export function personValuesOf(formData: FormData): PersonInput {
  const text = (name: string) => String(formData.get(name) ?? "");
  return { name: text("name"), email: text("email"), phone: text("phone") };
}

// The parse and error mapping of one person form, given the module's field error keys and its
// duplicate-email key (which is the email field's error too).
export function personForm(fieldErrorKeys: Record<PersonField, string>, emailTakenKey: string) {
  const fieldOfKey = new Map<string, PersonField>([
    ...Object.entries(fieldErrorKeys).map(([field, key]) => [key, field as PersonField] as const),
    [emailTakenKey, "email"],
  ]);

  // Parses the form. Every field zod refuses gets its own inline error, and nothing is saved.
  function parse(values: PersonInput): { input: PersonInput } | { state: PersonFormState } {
    const parsed = personInput.safeParse(values);
    if (parsed.success) return { input: parsed.data };
    const fieldErrors: Partial<Record<PersonField, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as PersonField;
      if (field in fieldErrorKeys) fieldErrors[field] = fieldErrorKeys[field];
    }
    if (Object.keys(fieldErrors).length === 0) return { state: { error: "errors.validation" } };
    return { state: { fieldErrors } };
  }

  // A module Validation with a field's key becomes that field's inline error; anything else is a form error.
  function stateOf(error: unknown): PersonFormState {
    if (error instanceof Validation) {
      const field = fieldOfKey.get(error.messageKey);
      if (field) return { fieldErrors: { [field]: error.messageKey } };
    }
    return toFormState(error);
  }

  return { parse, stateOf };
}

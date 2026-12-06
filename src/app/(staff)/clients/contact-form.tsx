"use client";

import { useActionState, useId, useState } from "react";
import NextLink from "next/link";
import { useTranslations } from "next-intl";
import { Alert, Button, Field, Heading, Input, Label, Link, ValidationMessage } from "@digdir/designsystemet-react";
import { useFocusFirstError } from "@/app/_components/use-focus-first-error";
import type { PersonField, PersonFormState, PersonInput } from "../person-input";
import { SetupLinkPanel } from "./setup-link-panel";

// The message namespace of a person form: contacts (Story 2.2) or staff users (Story 2.6).
export type PersonNamespace = "contacts" | "staffUsers";

// The one form for Add and Edit, of a contact (FR-2) or a staff user (FR-3). Each field shows its own
// inline error; the fields are controlled, so a refused save keeps every value entered. After Add the form
// gives way to "… added" with the new setup link (FR-4) and `backLabel` linking to `cancelHref`; Edit
// redirects instead.
export function ContactForm({
  action,
  initial,
  cancelHref,
  backLabel,
  namespace,
}: {
  action: (previous: PersonFormState, formData: FormData) => Promise<PersonFormState>;
  initial: PersonInput;
  cancelHref: string;
  backLabel: string;
  namespace: PersonNamespace;
}) {
  const t = useTranslations(`${namespace}.form`);
  const tRoot = useTranslations();
  const id = useId();
  const [state, formAction, pending] = useActionState(action, {});
  const [values, setValues] = useState(initial);
  const errors: Partial<Record<PersonField, string>> = state.fieldErrors ?? {};
  const tPerson = useTranslations(namespace);
  const formRef = useFocusFirstError(state);

  if (state.created) {
    return (
      <div className="form-stack client-form">
        <Alert data-color="success" data-size="sm">
          <Heading level={2} data-size="xs">
            {tPerson("added")}
          </Heading>
          <p>{tPerson("addedText", { name: state.created.name })}</p>
        </Alert>
        <SetupLinkPanel name={state.created.name} link={state.created.link} namespace={namespace} />
        <Link asChild>
          <NextLink href={cancelHref}>{backLabel}</NextLink>
        </Link>
      </div>
    );
  }

  function field(
    name: PersonField,
    label: string,
    props: { type?: "email" | "tel"; autoComplete?: string; description?: string } = {},
  ) {
    const { description, ...inputProps } = props;
    const inputId = `${id}-${name}`;
    const errorId = `${inputId}-error`;
    const message = errors[name];
    return (
      <Field>
        <Label htmlFor={inputId}>{label}</Label>
        {description && <Field.Description>{description}</Field.Description>}
        <Input
          id={inputId}
          name={name}
          value={values[name]}
          onChange={(event) => setValues((current) => ({ ...current, [name]: event.target.value }))}
          {...inputProps}
          {...(message ? { "aria-invalid": true as const, "aria-describedby": errorId } : {})}
        />
        {message && <ValidationMessage id={errorId}>{tRoot(message)}</ValidationMessage>}
      </Field>
    );
  }

  return (
    <form ref={formRef} className="form-stack client-form" action={formAction} noValidate>
      {state.error && (
        <Alert role="alert" data-color="danger" data-size="sm">
          {tRoot(state.error)}
        </Alert>
      )}
      {field("name", t("name"), { autoComplete: "name" })}
      {field("email", t("email"), { type: "email", autoComplete: "email", description: t("emailHint") })}
      {field("phone", t("phone"), { type: "tel", autoComplete: "tel", description: t("phoneHint") })}
      <div className="form-actions">
        <Button type="submit" loading={pending} disabled={pending}>
          {t("save")}
        </Button>
        <Link asChild>
          <NextLink href={cancelHref}>{t("cancel")}</NextLink>
        </Link>
      </div>
    </form>
  );
}

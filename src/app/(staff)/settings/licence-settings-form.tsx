"use client";

import { startTransition, useActionState, useId, useState, type FormEvent } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert, Button, Field, Input, Label, Paragraph, Textarea, ValidationMessage } from "@digdir/designsystemet-react";
import { useFocusFirstError } from "@/app/_components/use-focus-first-error";
import type { LicenceSettingsField, LicenceSettingsView } from "@/modules/licences";
import type { LicenceSettingsFormState } from "./actions";

// Settings → Licence (Story 6.2, FR-40): the price of the one licence type, in its currency (shown, never
// edited), and its text. Both fields are controlled and the form is submitted from onSubmit, so a refused
// save keeps what was typed. No version number is shown: a changed text is a new version, which only new
// licences get, as the note says. The saved message hides once a field is edited after the submit, even if
// the edit is undone, and stays hidden until the next save, so it never claims unsaved edits are saved.
export function LicenceSettingsForm({
  view,
  priceMax,
  textMax,
  saveAction,
}: {
  view: LicenceSettingsView;
  priceMax: number;
  textMax: number;
  saveAction: (previous: LicenceSettingsFormState, formData: FormData) => Promise<LicenceSettingsFormState>;
}) {
  const t = useTranslations("settings.licence");
  const tRoot = useTranslations();
  const format = useFormatter();
  const id = useId();
  const [state, formAction, pending] = useActionState(saveAction, {});
  const [values, setValues] = useState<Record<LicenceSettingsField, string>>({ price: view.price, text: view.text });
  const [edited, setEdited] = useState(false);
  const errors: Partial<Record<LicenceSettingsField, string>> = state.fieldErrors ?? {};
  const formRef = useFocusFirstError(state);
  const max: Record<LicenceSettingsField, number> = { price: priceMax, text: textMax };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setEdited(false);
    startTransition(() => formAction(data));
  }

  function set(field: LicenceSettingsField) {
    return (event: { target: { value: string } }) => {
      setValues((current) => ({ ...current, [field]: event.target.value }));
      setEdited(true);
    };
  }

  const errorId = (field: LicenceSettingsField) => `${id}-${field}-error`;
  // <Field> links its Field.Description and ValidationMessage to the control's aria-describedby itself.
  function errorProps(field: LicenceSettingsField) {
    return errors[field] ? { "aria-invalid": true as const } : {};
  }
  function error(field: LicenceSettingsField) {
    const message = errors[field];
    return message ? <ValidationMessage id={errorId(field)}>{tRoot(message, { max: format.number(max[field], { useGrouping: field !== "price" }) })}</ValidationMessage> : null;
  }

  return (
    <form ref={formRef} className="form-stack" onSubmit={submit} noValidate>
      {state.error && (
        <Alert role="alert" data-color="danger" data-size="sm">
          {tRoot(state.error)}
        </Alert>
      )}
      <Field>
        <Label htmlFor={`${id}-price`}>{t("price.label", { currency: view.currency })}</Label>
        <Field.Description>{t("price.hint")}</Field.Description>
        <Input
          id={`${id}-price`}
          name="price"
          inputMode="decimal"
          autoComplete="off"
          value={values.price}
          onChange={set("price")}
          size={12}
          {...errorProps("price")}
        />
        {error("price")}
      </Field>
      <Field>
        <Label htmlFor={`${id}-text`}>{t("text.label")}</Label>
        <Field.Description>{t("note")}</Field.Description>
        <Textarea id={`${id}-text`} name="text" rows={8} value={values.text} onChange={set("text")} {...errorProps("text")} />
        {error("text")}
      </Field>
      <div className="form-actions">
        <Button type="submit" loading={pending} disabled={pending}>
          {t("save")}
        </Button>
      </div>
      <Paragraph data-size="sm" role="status">
        {!pending && state.saved && !edited ? t("saved") : null}
      </Paragraph>
    </form>
  );
}

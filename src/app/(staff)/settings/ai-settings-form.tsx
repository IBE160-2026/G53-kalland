"use client";

import { startTransition, useActionState, useId, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Alert, Button, Field, Fieldset, Input, Label, Paragraph, Radio, Select, ValidationMessage } from "@digdir/designsystemet-react";
import { useFocusFirstError } from "@/app/_components/use-focus-first-error";
import type { AiSettingsField, AiSettingsView } from "@/modules/ai";
import type { AiSettingsFormState } from "./actions";

type Choice = "provider" | "model" | "effort";

// Settings → AI (Story 6.3). Each choice is a saved value or "Use environment default (X)", which saves
// null. The key input is a password field that is never pre-filled: leaving it empty keeps the saved key,
// and only "Remove saved key" clears it. The view gives only whether a key is saved and its last 4 characters.
// Submitted from onSubmit, so React does not reset the choices after a save. The key field is cleared only
// after a successful save, so a refused key stays for the user to correct. The saved message hides once a
// choice or the key field is edited after the submit, even if the edit is undone, and stays hidden until the
// next save, so it never claims unsaved edits are saved. "Key removed." stays, as edits do not undo it.
export function AiSettingsForm({
  view,
  keyMax,
  saveAction,
  removeKeyAction,
}: {
  view: AiSettingsView;
  keyMax: number;
  saveAction: (previous: AiSettingsFormState, formData: FormData) => Promise<AiSettingsFormState>;
  removeKeyAction: () => Promise<AiSettingsFormState>;
}) {
  const t = useTranslations("settings.ai");
  const tRoot = useTranslations();
  const id = useId();
  const [state, formAction, pending] = useActionState(saveAction, {});
  const [removeState, removeAction, removing] = useActionState(removeKeyAction, {});
  const [values, setValues] = useState<Record<Choice, string>>({
    provider: view.provider.source === "saved" ? view.provider.value : "",
    model: view.model.source === "saved" ? view.model.value : "",
    effort: view.effort.source === "saved" ? view.effort.value : "",
  });
  const [apiKey, setApiKey] = useState("");
  const [edited, setEdited] = useState(false);
  // Which form was sent last, so the status line speaks of that one.
  const [last, setLast] = useState<"save" | "remove" | null>(null);
  const errors: Partial<Record<AiSettingsField, string>> = state.fieldErrors ?? {};
  const formRef = useFocusFirstError(state);

  // Each action answer is a new object: a successful one clears the key field (set during render, as React
  // recommends for state that follows another value).
  const [answered, setAnswered] = useState(state);
  if (state !== answered) {
    setAnswered(state);
    if (state.saved) setApiKey("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setLast("save");
    setEdited(false);
    startTransition(() => formAction(data));
  }

  function set(field: Choice) {
    return (event: { target: { value: string } }) => {
      setValues((current) => ({ ...current, [field]: event.target.value }));
      setEdited(true);
    };
  }

  const errorId = (field: AiSettingsField) => `${id}-${field}-error`;
  // <Field> links its Field.Description and ValidationMessage to the control's aria-describedby itself.
  function errorProps(field: AiSettingsField) {
    return errors[field] ? { "aria-invalid": true as const } : {};
  }
  function error(field: AiSettingsField) {
    const message = errors[field];
    return message ? <ValidationMessage id={errorId(field)}>{tRoot(message, { max: keyMax })}</ValidationMessage> : null;
  }

  const keyStatus = view.keyUnreadable
    ? t("key.unreadable")
    : view.hasKey && view.last4
      ? t("key.saved", { last4: view.last4 })
      : view.envHasKey
        ? t("key.fromEnvironment")
        : t("key.none");
  // Nothing while a save or remove is on its way, so an earlier result is never shown as this one's.
  const status =
    pending || removing
      ? null
      : last === "remove"
        ? removeState.saved === "keyRemoved"
          ? t("keyRemoved")
          : null
        : !state.saved || edited
          ? null
          : state.saved === "key" && view.last4
            ? t("savedKey", { last4: view.last4 })
            : t("saved");

  const label = (group: "provider" | "model" | "effort", value: string) =>
    t.has(`${group}.options.${value}`) ? t(`${group}.options.${value}`) : value;

  return (
    <div className="form-stack">
      <form ref={formRef} className="form-stack" onSubmit={submit} noValidate>
        {state.error && (
          <Alert role="alert" data-color="danger" data-size="sm">
            {tRoot(state.error)}
          </Alert>
        )}
        <Fieldset {...(errors.provider ? { "aria-describedby": errorId("provider") } : {})}>
          <Fieldset.Legend>{t("provider.label")}</Fieldset.Legend>
          <Fieldset.Description>{t("provider.hint")}</Fieldset.Description>
          <Radio
            name="provider"
            value=""
            checked={values.provider === ""}
            onChange={set("provider")}
            {...(errors.provider ? { "aria-invalid": true as const } : {})}
            label={t("environmentDefault", { value: label("provider", view.provider.envDefault) })}
          />
          {view.providers.map((provider) => (
            <Radio
              key={provider}
              name="provider"
              value={provider}
              checked={values.provider === provider}
              onChange={set("provider")}
              {...(errors.provider ? { "aria-invalid": true as const } : {})}
              label={label("provider", provider)}
            />
          ))}
          {error("provider")}
        </Fieldset>
        <Field>
          <Label htmlFor={`${id}-model`}>{t("model.label")}</Label>
          <Field.Description>{t("model.hint")}</Field.Description>
          <Select id={`${id}-model`} name="model" value={values.model} onChange={set("model")} width="auto" {...errorProps("model")}>
            <Select.Option value="">{t("environmentDefault", { value: label("model", view.model.envDefault) })}</Select.Option>
            {view.models.map((model) => (
              <Select.Option key={model} value={model}>
                {label("model", model)}
              </Select.Option>
            ))}
          </Select>
          {error("model")}
        </Field>
        <Field>
          <Label htmlFor={`${id}-effort`}>{t("effort.label")}</Label>
          <Field.Description>{t("effort.hint")}</Field.Description>
          <Select id={`${id}-effort`} name="effort" value={values.effort} onChange={set("effort")} width="auto" {...errorProps("effort")}>
            <Select.Option value="">{t("environmentDefault", { value: label("effort", view.effort.envDefault) })}</Select.Option>
            {view.efforts.map((effort) => (
              <Select.Option key={effort} value={effort}>
                {label("effort", effort)}
              </Select.Option>
            ))}
          </Select>
          {error("effort")}
        </Field>
        <Field>
          <Label htmlFor={`${id}-apiKey`}>{t("key.label")}</Label>
          <Field.Description>{view.canStoreKey ? t("key.hint") : t("key.hintNoEncryption")}</Field.Description>
          <Input
            id={`${id}-apiKey`}
            name="apiKey"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={apiKey}
            onChange={(event) => {
              setApiKey(event.target.value);
              setEdited(true);
            }}
            {...errorProps("apiKey")}
          />
          {error("apiKey")}
        </Field>
        <div className="form-actions">
          <Button type="submit" loading={pending} disabled={pending}>
            {t("save")}
          </Button>
        </div>
      </form>
      <div className="form-stack">
        <Paragraph data-size="sm">{keyStatus}</Paragraph>
        {view.hasKey && (
          <form action={removeAction} onSubmit={() => setLast("remove")}>
            <Button type="submit" variant="secondary" data-size="sm" loading={removing} disabled={removing}>
              {t("key.remove")}
            </Button>
          </form>
        )}
        {removeState.error && (
          <Alert role="alert" data-color="danger" data-size="sm">
            {tRoot(removeState.error)}
          </Alert>
        )}
      </div>
      <p role="status">
        {status}
      </p>
    </div>
  );
}

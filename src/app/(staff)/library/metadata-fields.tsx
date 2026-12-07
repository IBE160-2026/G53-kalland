"use client";

import { useId, type ReactNode, type Ref } from "react";
import { useTranslations } from "next-intl";
import { Field, Fieldset, Input, Label, Textarea, ValidationMessage } from "@digdir/designsystemet-react";
import type { DraftFieldErrorKey, DraftFieldErrors, DraftFields, DraftKeyword } from "@/modules/images";
import { KeywordChips } from "../upload/keyword-chips";

export type TextName = "title" | "description" | "altText" | "placeName" | "dateTaken";
export type MetadataValues = Record<TextName | "latitude" | "longitude", string>;

// The stored fields as the inputs show them: blank for an empty field, the date as "YYYY-MM-DD".
export function metadataValuesOf(fields: DraftFields): MetadataValues {
  return {
    title: fields.title ?? "",
    description: fields.description ?? "",
    altText: fields.altText ?? "",
    placeName: fields.placeName ?? "",
    dateTaken: fields.dateTaken ?? "",
    latitude: fields.latitude?.toString() ?? "",
    longitude: fields.longitude?.toString() ?? "",
  };
}

// The changed-field marker's label (UX-DR-20): "Changed" in warning text after a field's label.
export function ChangedLabel({ changed }: { changed: boolean }) {
  const t = useTranslations("library.panel");
  if (!changed) return null;
  return (
    <>
      {" "}
      <span className="changed-label">{t("changed")}</span>
    </>
  );
}

// A field with the marker's 3 px warning bar on its left while it differs from the loaded value.
function Marked({ changed, children }: { changed: boolean; children: ReactNode }) {
  return (
    <div className="changed-field" data-changed={changed || undefined}>
      {children}
    </div>
  );
}

// The FR-17 fields in the Library's edit mode (Story 3.4, UX-DR-20/21/24): title, description, alt text,
// keywords (one flat list), place name, date taken and the position as one fieldset. Each differs from
// `initial` → changed-field marker. Read-only, with a note, while the metadata is not ready. Refused values
// show their message under the input. Nothing is saved here; the panel saves everything at once.
export function MetadataFields({
  values,
  initial,
  keywords,
  keywordsChanged,
  editable,
  errors,
  titleRef,
  onChange,
  onAddKeyword,
  onRemoveKeyword,
}: {
  values: MetadataValues;
  initial: MetadataValues;
  keywords: DraftKeyword[];
  keywordsChanged: boolean;
  editable: boolean;
  errors: DraftFieldErrors;
  titleRef?: Ref<HTMLInputElement>;
  onChange: (name: keyof MetadataValues, value: string) => void;
  onAddKeyword: (keyword: string) => void;
  onRemoveKeyword: (keywordId: string) => void;
}) {
  const t = useTranslations("upload.edit");
  const tRoot = useTranslations();
  const id = useId();
  const ids = (name: string) => ({ input: `${id}-${name}`, error: `${id}-${name}-error` });
  const changed = (name: keyof MetadataValues) => values[name] !== initial[name];
  const positionChanged = changed("latitude") || changed("longitude");

  // <Field> links its Field.Description and ValidationMessage to the control's aria-describedby itself.
  function errorProps(name: DraftFieldErrorKey) {
    return errors[name] ? { "aria-invalid": true as const } : {};
  }

  function error(name: DraftFieldErrorKey) {
    const message = errors[name];
    return message ? <ValidationMessage id={ids(name).error}>{tRoot(message)}</ValidationMessage> : null;
  }

  function textField(name: Exclude<TextName, "description">, description?: string, props: { inputMode?: "numeric" } = {}) {
    return (
      <Marked changed={changed(name)}>
        <Field>
          <Label htmlFor={ids(name).input}>
            {t(name)}
            <ChangedLabel changed={changed(name)} />
          </Label>
          {description && <Field.Description>{description}</Field.Description>}
          <Input
            id={ids(name).input}
            ref={name === "title" ? titleRef : undefined}
            value={values[name]}
            readOnly={!editable}
            onChange={(event) => onChange(name, event.target.value)}
            {...props}
            {...errorProps(name)}
          />
          {error(name)}
        </Field>
      </Marked>
    );
  }

  return (
    <div className="draft-editor">
      {!editable && <p className="draft-editor-note">{t("notReady")}</p>}

      {textField("title")}
      <Marked changed={changed("description")}>
        <Field>
          <Label htmlFor={ids("description").input}>
            {t("description")}
            <ChangedLabel changed={changed("description")} />
          </Label>
          <Textarea
            id={ids("description").input}
            rows={3}
            value={values.description}
            readOnly={!editable}
            onChange={(event) => onChange("description", event.target.value)}
            {...errorProps("description")}
          />
          {error("description")}
        </Field>
      </Marked>
      {textField("altText", t("altTextHint"))}

      <Marked changed={keywordsChanged}>
        <KeywordChips
          keywords={keywords}
          editable={editable}
          grouped={false}
          marker={<ChangedLabel changed={keywordsChanged} />}
          onAdd={async (keyword) => {
            onAddKeyword(keyword);
            return true;
          }}
          onRemove={onRemoveKeyword}
        />
        {error("keyword")}
      </Marked>

      {textField("placeName", t("placeHint"))}
      {textField("dateTaken", t("dateHint"), { inputMode: "numeric" })}

      <Marked changed={positionChanged}>
        <Fieldset {...(errors.position ? { "aria-describedby": ids("position").error } : {})}>
          <Fieldset.Legend>
            {t("position")}
            <ChangedLabel changed={positionChanged} />
          </Fieldset.Legend>
          <Fieldset.Description>{t("positionHint")}</Fieldset.Description>
          <div className="draft-editor-position">
            {(["latitude", "longitude"] as const).map((name) => (
              <Field key={name}>
                <Label htmlFor={ids(name).input}>{t(name === "latitude" ? "lat" : "lng")}</Label>
                <Input
                  id={ids(name).input}
                  inputMode="decimal"
                  value={values[name]}
                  readOnly={!editable}
                  onChange={(event) => onChange(name, event.target.value)}
                  {...errorProps(name)}
                  {...(errors.position ? { "aria-invalid": true as const } : {})}
                />
                {error(name)}
              </Field>
            ))}
          </div>
          {error("position")}
        </Fieldset>
      </Marked>
    </div>
  );
}

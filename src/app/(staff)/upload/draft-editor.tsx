"use client";

import { useEffect, useId, useImperativeHandle, useRef, useState, type FocusEvent, type Ref } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Field, Fieldset, Input, Label, Textarea, ValidationMessage } from "@digdir/designsystemet-react";
import type { DraftFieldErrorKey, DraftFieldErrors, DraftFieldInput, DraftFields, MetadataField } from "@/modules/images";
import { updateDraftFieldAction } from "./actions";
import { KeywordChips } from "./keyword-chips";

// How long typing must pause before a field is saved.
const DEBOUNCE_MS = 600;

type TextName = "title" | "description" | "altText" | "placeName" | "dateTaken";
type Values = Record<TextName | "latitude" | "longitude", string>;
// What a pending save is keyed by: one text field, or the position as a pair.
type SaveKey = TextName | "position";

// The inputs whose errors a save of `field` answers.
function errorKeysOf(field: DraftFieldInput): DraftFieldErrorKey[] {
  if (field.name === "position") return ["latitude", "longitude", "position"];
  if (field.name === "addKeyword") return ["keyword"];
  if (field.name === "removeKeyword") return [];
  return [field.name];
}

function initialValues(draft: DraftFields): Values {
  return {
    title: draft.title ?? "",
    description: draft.description ?? "",
    altText: draft.altText ?? "",
    placeName: draft.placeName ?? "",
    dateTaken: draft.dateTaken ?? "",
    latitude: draft.latitude?.toString() ?? "",
    longitude: draft.longitude?.toString() ?? "",
  };
}

function fingerprint(field: DraftFieldInput): string {
  return JSON.stringify(field);
}

// The stored values count as sent, so a field is saved only once it differs from them.
function initialSent(draft: DraftFields): Map<SaveKey, string> {
  const start = initialValues(draft);
  const sent = new Map<SaveKey, string>();
  for (const name of ["title", "description", "altText", "placeName", "dateTaken"] as const) {
    sent.set(name, fingerprint({ name, value: start[name] }));
  }
  sent.set("position", fingerprint({ name: "position", latitude: start.latitude, longitude: start.longitude }));
  return sent;
}

// The publish dialog's agency fields, as in images' METADATA_FIELDS (that module cannot be imported here).
const METADATA_FIELDS = ["title", "description", "altText", "keywords"] as const satisfies readonly MetadataField[];

export type DraftEditorHandle = {
  // Sends every pending save and waits for all of them ("Next image", "Publish this image"). True when
  // every save succeeded and no field holds a refused or unsaved value.
  flush: () => Promise<boolean>;
  // The agency fields that are empty in the editor now, for the missing-metadata dialog.
  missingFields: () => MetadataField[];
};

// "Check and correct — Changes save as you type" (UX-DR-18 Upload variant, FR-17, FR-16a). Every field is
// editable at once while the draft is ready or failed; read-only otherwise. A change is saved ~600 ms after
// typing stops, and on blur, one field per call and one call at a time, each carrying the version the last
// save returned, so two quick edits never conflict. A refused value keeps the typed text with its inline
// message. A failed save shows "Your change was not saved. Try again." and refreshes the page, so the
// next try uses the current version. The panel is keyed by image id: refreshed props bring the new version
// and keyword rows without wiping what the user typed.
export function DraftEditor({ draft, editable, ref }: { draft: DraftFields; editable: boolean; ref?: Ref<DraftEditorHandle> }) {
  const t = useTranslations("upload.edit");
  const tRoot = useTranslations();
  const router = useRouter();
  const id = useId();
  const [values, setValues] = useState<Values>(() => initialValues(draft));
  const [errors, setErrors] = useState<DraftFieldErrors>({});
  // The same errors, readable by flush() after the saves it waited for.
  const errorsRef = useRef<DraftFieldErrors>({});
  // "Saved" only once every queued save has succeeded; a failure stays until the queue is empty again.
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const inFlight = useRef(0);
  const failedInRun = useRef(false);

  const version = useRef(draft.version);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const timers = useRef(new Map<SaveKey, ReturnType<typeof setTimeout>>());
  const pending = useRef(new Map<SaveKey, DraftFieldInput>());
  // The value last sent per key, so an unchanged field is not saved again.
  const sent = useRef(initialSent(draft));

  // A refresh brings a newer version (another save, or after a conflict); never go back to an older one.
  useEffect(() => {
    version.current = Math.max(version.current, draft.version);
  }, [draft.version]);

  // `key` is set for a field save: after a failed save the value is pending again, so the next blur,
  // change or "Next image" tries it again.
  // Resolves to whether this save succeeded.
  function send(field: DraftFieldInput, key?: SaveKey): Promise<boolean> {
    if (inFlight.current === 0) failedInRun.current = false;
    inFlight.current += 1;
    if (!failedInRun.current) setStatus("saving");
    const run = async (): Promise<boolean> => {
      let result;
      try {
        result = await updateDraftFieldAction({ imageId: draft.id, version: version.current, field });
      } catch {
        result = { ok: false as const, error: "errors.saveFailed" };
      }
      const answered = errorKeysOf(field);
      const nextErrors = { ...errorsRef.current };
      for (const answeredKey of answered) delete nextErrors[answeredKey];
      if (!result.ok) Object.assign(nextErrors, result.fieldErrors);
      errorsRef.current = nextErrors;
      setErrors(nextErrors);
      inFlight.current -= 1;
      if (result.ok) {
        version.current = Math.max(version.current, result.version);
        if (inFlight.current === 0 && !failedInRun.current) setStatus("saved");
      } else if (result.fieldErrors) {
        if (inFlight.current === 0 && !failedInRun.current) setStatus("idle");
      } else {
        failedInRun.current = true;
        setStatus("failed");
        // Only while this is still the latest value sent for the key; a newer one must not be overwritten.
        if (key && sent.current.get(key) === fingerprint(field)) {
          sent.current.delete(key);
          if (!pending.current.has(key)) pending.current.set(key, field);
        }
        router.refresh();
      }
      return result.ok;
    };
    const done = queue.current.then(run);
    queue.current = done;
    return done;
  }

  function flushKey(key: SaveKey): Promise<boolean> {
    clearTimeout(timers.current.get(key));
    timers.current.delete(key);
    const field = pending.current.get(key);
    pending.current.delete(key);
    if (!field || sent.current.get(key) === fingerprint(field)) return Promise.resolve(true);
    sent.current.set(key, fingerprint(field));
    return send(field, key);
  }

  async function flushAll(): Promise<boolean> {
    const results = await Promise.all([...pending.current.keys()].map(flushKey));
    await queue.current;
    return results.every(Boolean) && pending.current.size === 0 && Object.keys(errorsRef.current).length === 0;
  }

  function missingFields(): MetadataField[] {
    const present: Record<MetadataField, boolean> = {
      title: values.title.trim() !== "",
      description: values.description.trim() !== "",
      altText: values.altText.trim() !== "",
      keywords: draft.keywords.length > 0,
    };
    return METADATA_FIELDS.filter((field) => !present[field]);
  }

  useImperativeHandle(ref, () => ({ flush: flushAll, missingFields }));

  // Leaving the image (another row, or the panel closes) still sends what was typed. The refs are only
  // read at unmount, after the last render.
  useEffect(() => {
    return () => void flushAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function schedule(key: SaveKey, field: DraftFieldInput, wait: boolean) {
    pending.current.set(key, field);
    clearTimeout(timers.current.get(key));
    timers.current.delete(key);
    if (wait) timers.current.set(key, setTimeout(() => void flushKey(key), DEBOUNCE_MS));
  }

  function setText(name: TextName, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
    schedule(name, { name, value }, true);
  }

  // The position is one save of both numbers. While only one of them is filled in, it waits for the blur,
  // so the "both or neither" message does not appear while the second is still being typed.
  function setCoordinate(name: "latitude" | "longitude", value: string) {
    const next = { ...values, [name]: value };
    setValues(next);
    const field: DraftFieldInput = { name: "position", latitude: next.latitude, longitude: next.longitude };
    schedule("position", field, (next.latitude.trim() === "") === (next.longitude.trim() === ""));
  }

  function onPositionBlur(event: FocusEvent<HTMLFieldSetElement>) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    void flushKey("position");
  }

  const ids = (name: string) => ({ input: `${id}-${name}`, error: `${id}-${name}-error` });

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
      <Field>
        <Label htmlFor={ids(name).input}>{t(name)}</Label>
        {description && <Field.Description>{description}</Field.Description>}
        <Input
          id={ids(name).input}
          value={values[name]}
          readOnly={!editable}
          onChange={(event) => setText(name, event.target.value)}
          onBlur={() => void flushKey(name)}
          {...props}
          {...errorProps(name)}
        />
        {error(name)}
      </Field>
    );
  }

  return (
    <div className="draft-editor">
      <div className="draft-editor-status">
        <span role="status" className="save-status" data-state={status === "saved" ? "saved" : status === "failed" ? "failed" : undefined}>
          {status === "saved" ? t("saved") : status === "failed" ? tRoot("errors.saveFailed") : ""}
        </span>
      </div>
      {!editable && <p className="draft-editor-note">{t("notReady")}</p>}

      {textField("title")}
      <Field>
        <Label htmlFor={ids("description").input}>{t("description")}</Label>
        <Textarea
          id={ids("description").input}
          rows={3}
          value={values.description}
          readOnly={!editable}
          onChange={(event) => setText("description", event.target.value)}
          onBlur={() => void flushKey("description")}
          {...errorProps("description")}
        />
        {error("description")}
      </Field>
      {textField("altText", t("altTextHint"))}

      <KeywordChips
        keywords={draft.keywords}
        editable={editable}
        onAdd={(keyword) => send({ name: "addKeyword", keyword })}
        onRemove={(keywordId) => void send({ name: "removeKeyword", keywordId })}
      />
      {error("keyword")}

      {textField("placeName", t("placeHint"))}
      {textField("dateTaken", t("dateHint"), { inputMode: "numeric" })}

      <Fieldset onBlur={onPositionBlur} {...(errors.position ? { "aria-describedby": ids("position").error } : {})}>
        <Fieldset.Legend>{t("position")}</Fieldset.Legend>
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
                onChange={(event) => setCoordinate(name, event.target.value)}
                {...errorProps(name)}
                {...(errors.position ? { "aria-invalid": true as const } : {})}
              />
              {error(name)}
            </Field>
          ))}
        </div>
        {error("position")}
      </Fieldset>
    </div>
  );
}

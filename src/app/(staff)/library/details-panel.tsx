"use client";

import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import Image from "next/image";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Alert, Button, Dropdown } from "@digdir/designsystemet-react";
import { DownloadIcon, MoreIcon, OpenIcon } from "@/app/_components/shell/icons";
import { StatusTag } from "@/app/_components/status-tag";
import type { DraftFieldErrorKey, DraftFieldErrors, DraftFields, DraftKeyword, ImageEditField, LibraryImage } from "@/modules/images";
import { CameraData } from "../upload/upload-details";
import { AccessControls, type AccessValue } from "./access-controls";
import {
  archiveImageAction,
  discardDraftAction,
  publishImageAction,
  restoreImageAction,
  revokeLicencesAction,
  saveImageEditsAction,
  type SaveImageEditsResult,
} from "./actions";
import { LIBRARY_LEAVE_EVENT } from "./library-href";
import type { ImageLicence } from "./load-image";
import { metadataValuesOf, MetadataFields, type MetadataValues, type TextName } from "./metadata-fields";
import { DiscardDialog } from "./discard-dialog";
import { processingTag } from "./processing-tag";
import { PublishDialog } from "./publish-dialog";
import { RevokeDialog } from "./revoke-dialog";
import { UnsavedDialog } from "./unsaved-dialog";

const UNFINISHED: LibraryImage["processingState"][] = ["uploading", "queued", "generating"];
const TEXT_NAMES: TextName[] = ["title", "description", "altText", "placeName", "dateTaken"];

type EditValue = { access: AccessValue; meta: MetadataValues; keywords: DraftKeyword[] };
// What counts as one field in "Unsaved changes (n fields)": the position is latitude and longitude together.
type Changed = Record<TextName | "position" | "keywords" | "visibility" | "clients" | "priceTier", boolean>;

function sameIds(a: { id: string }[], b: { id: string }[]): boolean {
  const ids = new Set(a.map((item) => item.id));
  return a.length === b.length && b.every((item) => ids.has(item.id));
}

function changesOf(initial: EditValue, value: EditValue): Changed {
  const text = Object.fromEntries(TEXT_NAMES.map((name) => [name, initial.meta[name] !== value.meta[name]])) as Record<TextName, boolean>;
  return {
    ...text,
    position: initial.meta.latitude !== value.meta.latitude || initial.meta.longitude !== value.meta.longitude,
    keywords: !sameIds(initial.keywords, value.keywords),
    visibility: initial.access.visibility !== value.access.visibility,
    // Hidden chips (outside Restricted) are not a change: the list is not sent then.
    clients: value.access.visibility === "restricted" && !sameIds(initial.access.clients, value.access.clients),
    priceTier: initial.access.priceTier !== value.access.priceTier,
  };
}

// The inputs whose errors a change of `name` answers.
function errorKeysOf(name: keyof MetadataValues): DraftFieldErrorKey[] {
  return name === "latitude" || name === "longitude" ? ["latitude", "longitude", "position"] : [name];
}

// The same-origin page a clicked link leaves to, or null when the click does not leave this image.
function leavingHref(event: MouseEvent): string | null {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(anchor instanceof HTMLAnchorElement) || (anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return null;
  // The tile of the image being edited does not leave it, unless it closes inline details (≤ 1240 px).
  if (anchor.getAttribute("aria-pressed") === "true" && anchor.getAttribute("aria-expanded") !== "true") return null;
  const url = new URL(anchor.href);
  if (url.origin !== window.location.origin) return null;
  if (url.pathname === window.location.pathname && url.search === window.location.search) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

// The Library Details panel (UX-DR-18, Library variant; UX-DR-20/21/23/24/25, FR-17, FR-21, Story 3.4).
// View mode is read-only, with the place (staff only), the camera details and how the metadata was made.
// Edit turns every FR-17 field and the access controls into inputs; each changed field has a marker and
// the footer counts them. Save changes sends everything in one call with the loaded version; a refused
// value keeps edit mode with its message, a failed save keeps edit mode and the values and refreshes, so a
// retry uses the current version. There is no autosave: leaving with changes (another tile, a link, a main
// tab) opens the Unsaved-changes dialog, and reload or close asks the browser's leave-page question.
// In view mode the header's more-actions menu archives or restores the image (FR-26, Story 4.2), with no
// confirmation since both are reversible; the panel stays on the image and focus returns to the menu.
// While the image has active licences the menu also offers "Revoke licences" (FR-25, Story 5.7), which
// opens the Revoke dialog; the status line then announces how many were revoked. A draft that was never
// published and is ready or failed also gets "Discard draft" (FR-20, Story 3.12), which opens the danger
// Discard dialog; after a confirmed discard the page goes to `closeHref`, the Library with no image selected.
// The "page" variant is the staff image page (/library/<id>, Story 4.3): an h1 title and the preview
// (at most 800 px) instead of the thumbnail; the "panel" variant links to it (`openHref`, which keeps the
// Library's search, filters and page) with an icon in the header.
export function DetailsPanel({
  variant = "panel",
  image,
  fields,
  latestRun,
  activeClients,
  activeLicences,
  paidPrice,
  openHref,
  closeHref,
}: {
  variant?: "panel" | "page";
  openHref?: string;
  closeHref: string;
  image: LibraryImage;
  fields: DraftFields;
  latestRun: { provider: string; promptVersion: string } | null;
  activeClients: { id: string; name: string }[];
  activeLicences: ImageLicence[];
  paidPrice: string | null;
}) {
  const t = useTranslations("library");
  const tUpload = useTranslations("upload.edit");
  const tRoot = useTranslations();
  const router = useRouter();
  const titleId = useId();
  const reasonId = useId();
  const menuId = useId();
  const editRef = useRef<HTMLButtonElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const visibilityRef = useRef<HTMLFieldSetElement>(null);
  const lastEdited = useRef<HTMLElement | null>(null);
  const newKeywordCount = useRef(0);
  const [edit, setEdit] = useState<{ initial: EditValue; value: EditValue } | null>(null);
  const [errors, setErrors] = useState<DraftFieldErrors>({});
  // What the status line announces after the last action.
  const [saved, setSaved] = useState<"saved" | "archived" | "restored" | "revoked" | null>(null);
  const [revokedCount, setRevokedCount] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  // A new Revoke dialog (all ticked, no reason) each time it opens.
  const [revokeKey, setRevokeKey] = useState(0);
  // Where a guarded link was going, while the Unsaved-changes dialog is open.
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  // Where focus goes after the next render.
  const focusTarget = useRef<"edit" | "more" | "first" | "lastEdited" | null>(null);
  const [pending, startTransition] = useTransition();

  const metadataEditable = fields.processingState === "ready" || fields.processingState === "failed";
  const changed = edit ? changesOf(edit.initial, edit.value) : null;
  const changes = changed ? Object.values(changed).filter(Boolean).length : 0;
  const dirty = changes > 0;

  // Focus moves once the panel has re-rendered and no action is pending. "first" is Title, or Visibility
  // while the metadata is read-only; "lastEdited" falls back to it when that input is gone.
  useEffect(() => {
    const target = focusTarget.current;
    if (!target || pending) return;
    focusTarget.current = null;
    if (target === "edit") editRef.current?.focus();
    else if (target === "more") moreRef.current?.focus();
    else if (target === "lastEdited" && lastEdited.current?.isConnected) lastEdited.current.focus();
    else if (metadataEditable) titleInputRef.current?.focus();
    else visibilityRef.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
  });

  // While there are changes, a click on a same-origin link or a filter change opens the dialog instead of
  // leaving (links in the capture phase, before Next.js's Link handles them), and reload or close asks first.
  useEffect(() => {
    if (!dirty) return;
    function onClick(event: MouseEvent) {
      const href = leavingHref(event);
      if (!href) return;
      event.preventDefault();
      event.stopPropagation();
      setLeaveTo(href);
    }
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    function onLeave(event: Event) {
      event.preventDefault();
      setLeaveTo((event as CustomEvent<{ href: string }>).detail.href);
    }
    document.addEventListener("click", onClick, true);
    window.addEventListener(LIBRARY_LEAVE_EVENT, onLeave);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener(LIBRARY_LEAVE_EVENT, onLeave);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [dirty]);

  const unfinished = UNFINISHED.includes(image.processingState);
  const canPublish = image.status === "draft";
  // The width comes from the latest file version, set when the file is stored: then a staff copy can be made.
  const hasFile = image.width !== null;
  const archived = image.status === "archived";
  const processing = processingTag(image);

  function startEdit() {
    const initial: EditValue = {
      access: { visibility: image.visibility, priceTier: image.priceTier, clients: image.clients },
      meta: metadataValuesOf(fields),
      keywords: fields.keywords,
    };
    setEdit({ initial, value: initial });
    setErrors({});
    setSaved(null);
    setError(null);
    lastEdited.current = null;
    focusTarget.current = "first";
  }

  function update(change: Partial<EditValue>) {
    setEdit((current) => current && { ...current, value: { ...current.value, ...change } });
  }

  function forget(keys: DraftFieldErrorKey[]) {
    setErrors((current) => {
      const next = { ...current };
      for (const key of keys) delete next[key];
      return next;
    });
  }

  function setMeta(name: keyof MetadataValues, value: string) {
    if (!edit) return;
    update({ meta: { ...edit.value.meta, [name]: value } });
    forget(errorKeysOf(name));
  }

  // A new keyword lives in the panel until Save changes, with a temporary id.
  function addKeyword(keyword: string) {
    if (!edit) return;
    newKeywordCount.current += 1;
    const row: DraftKeyword = { id: `new-${newKeywordCount.current}`, keyword, source: "staff", category: null };
    update({ keywords: [...edit.value.keywords, row] });
    forget(["keyword"]);
  }

  function removeKeyword(keywordId: string) {
    if (!edit) return;
    update({ keywords: edit.value.keywords.filter((k) => k.id !== keywordId) });
  }

  // Cancel drops the changes without asking.
  function cancelEdit() {
    setEdit(null);
    setErrors({});
    setError(null);
    focusTarget.current = "edit";
  }

  // Everything in one call: the changed metadata fields, the keyword diff, and the access settings (only
  // when one of them changed, so a retry never overwrites another tab's access) with the restricted list
  // as a diff. `then` runs after a successful save (the dialog's "Save changes"). With no changes it
  // leaves edit mode as Cancel does, without saving.
  function save(then?: () => void) {
    if (!edit) return;
    const { initial, value } = edit;
    const diff = changesOf(initial, value);
    if (!Object.values(diff).some(Boolean)) {
      cancelEdit();
      return;
    }
    const accessChanged = diff.visibility || diff.priceTier || diff.clients;
    const sent: ImageEditField[] = TEXT_NAMES.filter((name) => diff[name]).map((name) => ({ name, value: value.meta[name] }));
    if (diff.position) sent.push({ name: "position", latitude: value.meta.latitude, longitude: value.meta.longitude });
    const initialKeywordIds = new Set(initial.keywords.map((k) => k.id));
    const valueKeywordIds = new Set(value.keywords.map((k) => k.id));
    const initialClientIds = new Set(initial.access.clients.map((client) => client.id));
    const valueClientIds = new Set(value.access.clients.map((client) => client.id));
    startTransition(async () => {
      let result: SaveImageEditsResult;
      try {
        result = await saveImageEditsAction({
          imageId: image.id,
          version: image.version,
          access: accessChanged
            ? {
                visibility: value.access.visibility,
                priceTier: value.access.priceTier,
                // Hidden chips are not sent: outside Restricted the module deletes the list.
                clients:
                  value.access.visibility === "restricted"
                    ? {
                        added: [...valueClientIds].filter((id) => !initialClientIds.has(id)),
                        removed: [...initialClientIds].filter((id) => !valueClientIds.has(id)),
                      }
                    : { added: [], removed: [] },
              }
            : undefined,
          fields: sent,
          keywords: {
            added: value.keywords.filter((k) => !initialKeywordIds.has(k.id)).map((k) => k.keyword),
            removed: initial.keywords.filter((k) => !valueKeywordIds.has(k.id)).map((k) => k.id),
          },
        });
      } catch {
        result = { ok: false, error: "errors.saveFailed" };
      }
      setLeaveTo(null);
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        setError(result.error ?? null);
        // A stale version: load the current one, so trying again can succeed. The refresh runs in a
        // transition, so Save changes stays disabled until the current version has arrived.
        if (result.error === "errors.saveFailed") startTransition(() => router.refresh());
        focusTarget.current = "lastEdited";
        return;
      }
      setEdit(null);
      setErrors({});
      setError(null);
      setSaved("saved");
      if (then) then();
      else focusTarget.current = "edit";
    });
  }

  function go(href: string) {
    const samePage = new URL(href, window.location.href).pathname === window.location.pathname;
    router.push(href, { scroll: !samePage });
  }

  function saveAndLeave() {
    const href = leaveTo;
    if (href) save(() => go(href));
  }

  function discardAndLeave() {
    const href = leaveTo;
    setLeaveTo(null);
    setEdit(null);
    setErrors({});
    setError(null);
    if (href) go(href);
  }

  function keepEditing() {
    setLeaveTo(null);
    focusTarget.current = "lastEdited";
  }

  function publish() {
    setDialogOpen(false);
    setSaved(null);
    startTransition(async () => {
      const result = await publishImageAction({ imageId: image.id });
      setError(result.error ?? null);
      if (!result.error) focusTarget.current = "edit";
    });
  }

  // Archive or Restore from the more-actions menu. The panel stays on the image, which comes back with
  // its new status; a Conflict (someone else changed it first) loads the current state.
  function changeStatus(action: "archive" | "restore") {
    setMenuOpen(false);
    setSaved(null);
    startTransition(async () => {
      const result = await (action === "archive" ? archiveImageAction : restoreImageAction)({ imageId: image.id });
      setError(result.error ?? null);
      if (result.error === "errors.conflict") router.refresh();
      if (!result.error) setSaved(action === "archive" ? "archived" : "restored");
      focusTarget.current = "more";
    });
  }

  function openRevoke() {
    setMenuOpen(false);
    setRevokeError(null);
    setRevokeKey((key) => key + 1);
    setRevokeOpen(true);
  }

  function closeRevoke() {
    setRevokeOpen(false);
    focusTarget.current = "more";
  }

  // Revokes the ticked licences. A refused reason stays in the dialog; a Conflict (a licence was revoked
  // meanwhile) closes it with the message and loads the current licences.
  function revoke(licenceIds: string[], reason: string) {
    setSaved(null);
    startTransition(async () => {
      const result = await revokeLicencesAction({ imageId: image.id, licenceIds, reason });
      if (result.error && result.error !== "errors.conflict") {
        setRevokeError(result.error);
        return;
      }
      setRevokeOpen(false);
      setError(result.error ?? null);
      if (result.error) router.refresh();
      else {
        setRevokedCount(result.revoked ?? 0);
        setSaved("revoked");
      }
      focusTarget.current = "more";
    });
  }

  function openDiscard() {
    setMenuOpen(false);
    setDiscardOpen(true);
  }

  function closeDiscard() {
    setDiscardOpen(false);
    focusTarget.current = "more";
  }

  // Discards the draft. On success, or when it is already gone (discarded in another tab), the page leaves
  // for the Library with no image selected; a refusal closes the dialog with the message on the status line (a Conflict also loads the
  // current state, which the action revalidated).
  function discard() {
    setSaved(null);
    startTransition(async () => {
      const result = await discardDraftAction({ imageId: image.id });
      if (!result.error || result.error === "errors.notFound") {
        router.replace(closeHref);
        return;
      }
      setDiscardOpen(false);
      setError(result.error);
      if (result.error === "errors.conflict") router.refresh();
      focusTarget.current = "more";
    });
  }

  // The last input staff changed, for "Keep editing".
  function rememberEdited(event: FormEvent<HTMLDivElement>) {
    if (event.target instanceof HTMLElement) lastEdited.current = event.target;
  }

  const visibilityLabel = t(`visibility.${image.visibility}`);
  const priceLabel = image.priceTier === "free" ? t("free") : paidPrice ? t("access.pricePerLicence", { price: paidPrice }) : t("paid");
  const hasPosition = fields.latitude !== null && fields.longitude !== null;
  const onPage = variant === "page";
  const Title = onPage ? "h1" : "h2";
  // The header's actions: the open-page link (panel only, in view and edit mode) and the more-actions
  // menu (view mode only).
  const openLink = onPage ? undefined : openHref;
  const hasActions = openLink !== undefined || !edit;
  const canRevoke = activeLicences.length > 0;
  const canDiscard = image.status === "draft" && image.publishedAt === null && !unfinished;
  const moreActionsLabel = archived
    ? canRevoke ? "panel.moreActionsRestoreRevoke" : "panel.moreActionsRestore"
    : canDiscard
      ? canRevoke ? "panel.moreActionsArchiveDiscardRevoke" : "panel.moreActionsArchiveDiscard"
      : canRevoke ? "panel.moreActionsArchiveRevoke" : "panel.moreActionsArchive";

  return (
    <section className="details-panel" data-variant={variant} aria-labelledby={titleId}>
      <header className="panel-header" data-actions={hasActions ? true : undefined}>
        <Title id={titleId} className="panel-title">
          {image.title}
        </Title>
        <p className="panel-file">{image.filename}</p>
        {hasActions && (
          <div className="panel-actions">
            {openLink && (
              <Button asChild variant="tertiary" data-size="sm" icon>
                <NextLink href={openLink} aria-label={t("panel.openFullPage")}>
                  <OpenIcon />
                </NextLink>
              </Button>
            )}
            {!edit && (
              <>
                <Button
                  ref={moreRef}
                  variant="tertiary"
                  data-size="sm"
                  icon
                  popoverTarget={menuId}
                  aria-label={t(moreActionsLabel)}
                  disabled={pending}
                >
                  <MoreIcon />
                </Button>
                <Dropdown id={menuId} data-size="sm" placement="bottom-end" open={menuOpen} onOpen={() => setMenuOpen(true)} onClose={() => setMenuOpen(false)}>
                  <Dropdown.List>
                    <Dropdown.Item>
                      <Dropdown.Button onClick={() => changeStatus(archived ? "restore" : "archive")}>
                        {t(archived ? "panel.restore" : "panel.archive")}
                      </Dropdown.Button>
                    </Dropdown.Item>
                    {canDiscard && (
                      <Dropdown.Item>
                        <Dropdown.Button onClick={openDiscard}>{t("panel.discard")}</Dropdown.Button>
                      </Dropdown.Item>
                    )}
                    {canRevoke && (
                      <Dropdown.Item>
                        <Dropdown.Button onClick={openRevoke}>{t("panel.revoke")}</Dropdown.Button>
                      </Dropdown.Item>
                    )}
                  </Dropdown.List>
                </Dropdown>
              </>
            )}
          </div>
        )}
      </header>

      <div className="panel-loupe">
        {image.width !== null && image.height !== null && (
          <Image
            src={`/api/images/${image.id}/${onPage ? "preview" : "thumbnail"}`}
            alt={image.alt}
            width={image.width}
            height={image.height}
            unoptimized
          />
        )}
      </div>

      <div className="panel-status">
        <StatusTag state={image.status}>{t(`tag.${image.status}`)}</StatusTag>
        {processing && <StatusTag state={processing}>{t(`tag.${processing}`)}</StatusTag>}
        <span role="status" className="save-status" data-state={saved ? "saved" : undefined}>
          {saved === "revoked" ? t("panel.revoked", { n: revokedCount }) : saved ? t(`panel.${saved}`) : ""}
        </span>
      </div>

      {error && (
        <Alert data-color="danger" data-size="sm">
          {tRoot(error)}
        </Alert>
      )}

      {edit && changed ? (
        <div className="panel-edit" onChange={rememberEdited}>
          <section className="panel-section">
            <h3 className="section-title">{t("panel.whoCanSeeIt")}</h3>
            <AccessControls
              value={edit.value.access}
              changed={changed}
              onChange={(access) => update({ access })}
              activeClients={activeClients}
              activeLicences={activeLicences}
              paidPrice={paidPrice}
              visibilityRef={visibilityRef}
            />
          </section>
          <section className="panel-section">
            <h3 className="section-title">{t("panel.metadata")}</h3>
            <MetadataFields
              values={edit.value.meta}
              initial={edit.initial.meta}
              keywords={edit.value.keywords}
              keywordsChanged={changed.keywords}
              editable={metadataEditable}
              errors={errors}
              titleRef={titleInputRef}
              onChange={setMeta}
              onAddKeyword={addKeyword}
              onRemoveKeyword={removeKeyword}
            />
          </section>
        </div>
      ) : (
        <>
          <section className="panel-section">
            <h3 className="section-title">{t("panel.whoCanSeeIt")}</h3>
            <dl className="key-values">
              <dt>{t("access.visibility")}</dt>
              <dd>{visibilityLabel}</dd>
              {image.visibility === "restricted" && (
                <>
                  <dt>{t("access.clients")}</dt>
                  <dd>{image.clients.length > 0 ? image.clients.map((client) => client.name).join(", ") : t("panel.none")}</dd>
                </>
              )}
              <dt>{t("access.price")}</dt>
              <dd className={image.priceTier === "paid" ? "price" : undefined}>{priceLabel}</dd>
            </dl>
            {image.visibility === "restricted" && image.clients.length === 0 && (
              <Alert data-color="warning" data-size="sm">
                {t("access.noClients")}
              </Alert>
            )}
          </section>

          <section className="panel-section">
            <h3 className="section-title">{t("panel.metadata")}</h3>
            <dl className="key-values">
              <dt>{t("panel.description")}</dt>
              <dd>{image.description ?? t("panel.none")}</dd>
              <dt>{t("panel.altText")}</dt>
              <dd>{image.altText ?? t("panel.none")}</dd>
              <dt>{t("panel.keywords")}</dt>
              <dd>{image.keywords.length > 0 ? image.keywords.join(", ") : t("panel.none")}</dd>
              <dt>{t("panel.dateTaken")}</dt>
              <dd>{fields.dateTaken ?? t("panel.none")}</dd>
            </dl>
          </section>

          {(fields.placeName !== null || hasPosition) && (
            <section className="panel-section">
              <h3 className="section-title">{t("panel.place")}</h3>
              <p className="draft-editor-note">{tUpload("placeHint")}</p>
              <dl className="key-values">
                {fields.placeName !== null && (
                  <>
                    <dt>{t("panel.placeName")}</dt>
                    <dd>{fields.placeName}</dd>
                  </>
                )}
                {hasPosition && (
                  <>
                    <dt>{t("panel.position")}</dt>
                    <dd>{t("panel.positionValue", { latitude: String(fields.latitude), longitude: String(fields.longitude) })}</dd>
                  </>
                )}
              </dl>
            </section>
          )}
        </>
      )}

      <CameraData draft={fields} heading={t("panel.cameraDetails")} />

      {latestRun && (
        <section className="panel-section">
          <h3 className="section-title">{t("panel.howMade")}</h3>
          <dl className="key-values">
            <dt>{t("panel.provider")}</dt>
            <dd>{latestRun.provider}</dd>
            <dt>{t("panel.promptVersion")}</dt>
            <dd>{latestRun.promptVersion}</dd>
          </dl>
        </section>
      )}

      <footer className="panel-footer">
        {edit ? (
          <>
            <Button onClick={() => save()} loading={pending} disabled={pending}>
              {t("panel.save")}
            </Button>
            <Button variant="secondary" onClick={cancelEdit} disabled={pending}>
              {t("panel.cancel")}
            </Button>
            {/* A polite live region, so the unsaved count is announced (UX-DR-51); not a second role="status"
                beside the panel's save status above. */}
            <span aria-live="polite" className="save-status" data-state={dirty ? "unsaved" : undefined}>
              {dirty ? t("panel.unsaved", { n: changes }) : t("panel.noChanges")}
            </span>
          </>
        ) : (
          <>
            {canPublish && (
              <Button
                onClick={() => (image.missingFields.length > 0 ? setDialogOpen(true) : publish())}
                disabled={unfinished || pending}
                aria-describedby={unfinished ? reasonId : undefined}
              >
                {t("panel.publish")}
              </Button>
            )}
            {hasFile && (
              <Button asChild variant={canPublish ? "secondary" : "primary"}>
                <a href={`/api/images/${image.id}/staff-copy`} download>
                  <DownloadIcon />
                  {t("panel.staffCopy")}
                </a>
              </Button>
            )}
            <Button ref={editRef} variant="secondary" onClick={startEdit} disabled={pending}>
              {t("panel.edit")}
            </Button>
            {canPublish && unfinished && (
              <p id={reasonId} className="panel-reason">
                {t("panel.notReady")}
              </p>
            )}
          </>
        )}
      </footer>

      <PublishDialog
        open={dialogOpen}
        missingFields={image.missingFields}
        onConfirm={publish}
        onCancel={() => setDialogOpen(false)}
      />
      {canDiscard && (
        <DiscardDialog open={discardOpen} title={image.title} pending={pending} onConfirm={discard} onCancel={closeDiscard} />
      )}
      {canRevoke && (
        <RevokeDialog
          key={revokeKey}
          open={revokeOpen}
          status={image.status}
          visibility={image.visibility}
          licences={activeLicences}
          pending={pending}
          error={revokeError}
          onConfirm={revoke}
          onCancel={closeRevoke}
        />
      )}
      <UnsavedDialog
        open={leaveTo !== null}
        title={image.title}
        saving={pending}
        onSave={saveAndLeave}
        onDiscard={discardAndLeave}
        onKeepEditing={keepEditing}
      />
    </section>
  );
}

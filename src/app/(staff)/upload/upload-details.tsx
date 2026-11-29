"use client";

import { Fragment, useEffect, useId, useRef, useState, useTransition } from "react";
import Image from "next/image";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Alert, Button, Link } from "@digdir/designsystemet-react";
import { StatusTag } from "@/app/_components/status-tag";
import type { DraftFields, LibraryImage, MetadataField, UploadRow } from "@/modules/images";
import { PublishDialog } from "../library/publish-dialog";
import { publishUploadAction } from "./actions";
import { failureReasonKey, publishAction, type RowKind } from "./batch-progress";
import { DraftEditor, type DraftEditorHandle } from "./draft-editor";

// Set by "Next image", so the next panel takes focus once it mounts.
let focusNextPanel = false;

// The Upload Details panel (UX-DR-18, Upload variant; FR-17, FR-19a): the selected file's thumbnail,
// title, file name and status, "Check and correct — Changes save as you type" with the camera data
// read-only, who can see it and its price, "Publish this image" with the Library's missing-metadata
// dialog, and "Next image". A failed image says why (Story 3.2), can be filled in by hand and stays
// publishable. A published or archived image is changed in the Library, not here. `inline` is the
// accordion under the selected row at ≤ 1240 px: no loupe, and "Close details".
export function UploadDetails({
  image,
  draft,
  kind,
  failureReason,
  paidPrice,
  nextHref,
  closeHref,
  inline,
}: {
  image: LibraryImage;
  draft: DraftFields | null;
  kind: RowKind;
  failureReason: UploadRow["failureReason"];
  paidPrice: string | null;
  // The next selectable row; null on the last one.
  nextHref: string | null;
  closeHref: string;
  inline: boolean;
}) {
  const t = useTranslations("library");
  const tUpload = useTranslations("upload");
  const tRoot = useTranslations();
  const router = useRouter();
  const titleId = useId();
  const reasonId = useId();
  const editHeadingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const editor = useRef<DraftEditorHandle>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [missing, setMissing] = useState<MetadataField[]>(image.missingFields);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [leaving, setLeaving] = useState(false);

  const action = publishAction(image);
  const unfinished = action === "notReady";

  useEffect(() => {
    if (!focusNextPanel) return;
    focusNextPanel = false;
    headingRef.current?.focus();
  }, []);

  // What was typed is saved first; a failed or refused save stops here, with its message on screen.
  async function saveTyped(): Promise<boolean> {
    return (await editor.current?.flush()) ?? true;
  }

  // "Publish this image": the missing-metadata dialog is decided from the editor's values once they are
  // saved (the server props may still predate them), or from the stored fields without an editor.
  function startPublish() {
    startTransition(async () => {
      if (!(await saveTyped())) return;
      const fields = editor.current?.missingFields() ?? image.missingFields;
      if (fields.length > 0) {
        setMissing(fields);
        setDialogOpen(true);
        return;
      }
      await publishNow();
    });
  }

  async function publishNow() {
    const result = await publishUploadAction({ imageId: image.id });
    setError(result.error ?? null);
  }

  function confirmPublish() {
    setDialogOpen(false);
    startTransition(async () => {
      if (await saveTyped()) await publishNow();
    });
  }

  // Pending saves are sent first, then the next row is selected; if one fails, the panel stays.
  async function next() {
    if (!nextHref) return;
    setLeaving(true);
    if (!(await saveTyped())) {
      setLeaving(false);
      return;
    }
    focusNextPanel = true;
    router.push(nextHref, { scroll: false });
  }

  const priceLabel =
    image.priceTier === "free" ? t("free") : paidPrice ? t("access.pricePerLicence", { price: paidPrice }) : t("paid");

  return (
    <section className="details-panel" data-inline={inline || undefined} aria-labelledby={titleId}>
      <header className="panel-header">
        <h2 id={titleId} ref={headingRef} tabIndex={-1} className="panel-title">
          {image.title}
        </h2>
        <p className="panel-file">{image.filename}</p>
        {inline && (
          <Link asChild className="panel-close">
            <NextLink href={closeHref} scroll={false}>
              {tUpload("edit.closeDetails")}
            </NextLink>
          </Link>
        )}
      </header>

      {!inline && (
        <div className="panel-loupe">
          {image.width !== null && image.height !== null && (
            <Image src={`/api/images/${image.id}/thumbnail`} alt={image.altText ?? ""} width={image.width} height={image.height} unoptimized />
          )}
        </div>
      )}

      <div className="panel-status">
        <StatusTag state={kind}>{tUpload(`tag.${kind}`)}</StatusTag>
      </div>

      {kind === "failed" && failureReason && (
        <Alert data-color="danger" data-size="sm">
          {tUpload("failure.message", { reason: tRoot(failureReasonKey(failureReason)) })}
        </Alert>
      )}

      {error && (
        <Alert data-color="danger" data-size="sm">
          {tRoot(error)}
        </Alert>
      )}

      {draft && (
        <section className="panel-section" aria-labelledby={editHeadingId}>
          <h3 id={editHeadingId} className="section-title">
            {tUpload("edit.heading")} <span className="section-subtitle">{tUpload("edit.autosave")}</span>
          </h3>
          {draft.status === "draft" ? (
            <DraftEditor
              // Remounted when it turns editable, so values that arrived with the metadata are shown.
              key={String(draft.processingState === "ready" || draft.processingState === "failed")}
              ref={editor}
              draft={draft}
              editable={draft.processingState === "ready" || draft.processingState === "failed"}
            />
          ) : (
            <p className="draft-editor-note">
              {tUpload("edit.published")}{" "}
              <Link asChild>
                <NextLink href={`/library?image=${image.id}`}>{tUpload("edit.openInLibrary")}</NextLink>
              </Link>
            </p>
          )}
          <CameraData draft={draft} />
        </section>
      )}

      <section className="panel-section">
        <h3 className="section-title">{t("panel.whoCanSeeIt")}</h3>
        <dl className="key-values">
          <dt>{t("access.visibility")}</dt>
          <dd>{t(`visibility.${image.visibility}`)}</dd>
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

      <footer className="panel-footer">
        {action !== "hidden" && (
          <Button
            onClick={startPublish}
            disabled={unfinished || pending}
            aria-describedby={unfinished ? reasonId : undefined}
          >
            {t("panel.publish")}
          </Button>
        )}
        <Button variant="secondary" onClick={() => void next()} disabled={!nextHref || leaving}>
          {tUpload("edit.next")}
        </Button>
        {unfinished && (
          <p id={reasonId} className="panel-reason">
            {t("panel.notReady")}
          </p>
        )}
      </footer>

      <PublishDialog
        open={dialogOpen}
        missingFields={missing}
        onConfirm={confirmPublish}
        onCancel={() => setDialogOpen(false)}
      />
    </section>
  );
}

// Camera data from the file (FR-17): read-only. With a `heading`, the Library's "Camera details" section
// (Story 3.4), left out when the file has no camera data.
export function CameraData({ draft, heading }: { draft: DraftFields; heading?: string }) {
  const t = useTranslations("upload.edit");
  const camera = [draft.cameraMake, draft.cameraModel].filter(Boolean).join(" ");
  const rows = [
    { key: "camera", value: camera || null },
    { key: "lens", value: draft.lens },
    { key: "exposureTime", value: draft.exposureTime && t("cameraValue.exposureTime", { value: draft.exposureTime }) },
    { key: "fNumber", value: draft.fNumber !== null ? t("cameraValue.fNumber", { value: draft.fNumber }) : null },
    { key: "focalLength", value: draft.focalLength !== null ? t("cameraValue.focalLength", { value: draft.focalLength }) : null },
    { key: "iso", value: draft.iso !== null ? String(draft.iso) : null },
  ].filter((row) => row.value);
  if (heading && rows.length === 0) return null;
  const list = (
    <dl className="key-values">
      {rows.map((row) => (
        <Fragment key={row.key}>
          <dt>{t(`cameraField.${row.key}`)}</dt>
          <dd>{row.value}</dd>
        </Fragment>
      ))}
    </dl>
  );
  if (heading) {
    return (
      <section className="panel-section">
        <h3 className="section-title">{heading}</h3>
        {list}
      </section>
    );
  }
  return (
    <div className="camera-data">
      <h4 className="camera-data-title">{t("camera")}</h4>
      {rows.length > 0 ? list : <p className="draft-editor-note">{t("noCamera")}</p>}
    </div>
  );
}

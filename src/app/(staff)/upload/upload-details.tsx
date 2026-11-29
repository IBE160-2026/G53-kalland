"use client";

import { useId, useState, useTransition } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Alert, Button } from "@digdir/designsystemet-react";
import { StatusTag } from "@/app/_components/status-tag";
import type { LibraryImage, UploadRow } from "@/modules/images";
import { PublishDialog } from "../library/publish-dialog";
import { publishUploadAction } from "./actions";
import { failureReasonKey, publishAction, type RowKind } from "./batch-progress";

// The Upload Details panel, first cut (UX-DR-18, Upload variant; FR-19a): the selected file's thumbnail,
// title, file name, status, who can see it and its price, the S4 warning, and "Publish this image" with
// the Library's missing-metadata dialog. A failed image says why (Story 3.2) and stays publishable.
// Editable fields and autosave come with Story 3.3.
export function UploadDetails({
  image,
  kind,
  failureReason,
  paidPrice,
}: {
  image: LibraryImage;
  kind: RowKind;
  failureReason: UploadRow["failureReason"];
  paidPrice: string | null;
}) {
  const t = useTranslations("library");
  const tUpload = useTranslations("upload");
  const tRoot = useTranslations();
  const titleId = useId();
  const reasonId = useId();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const action = publishAction(image);
  const unfinished = action === "notReady";

  function publish() {
    setDialogOpen(false);
    startTransition(async () => {
      const result = await publishUploadAction({ imageId: image.id });
      setError(result.error ?? null);
    });
  }

  const priceLabel =
    image.priceTier === "free" ? t("free") : paidPrice ? t("access.pricePerLicence", { price: paidPrice }) : t("paid");

  return (
    <section className="details-panel" aria-labelledby={titleId}>
      <header className="panel-header">
        <h2 id={titleId} className="panel-title">
          {image.title}
        </h2>
        <p className="panel-file">{image.filename}</p>
      </header>

      <div className="panel-loupe">
        {image.width !== null && image.height !== null && (
          <Image src={`/api/images/${image.id}/thumbnail`} alt={image.altText ?? ""} width={image.width} height={image.height} unoptimized />
        )}
      </div>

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

      {action !== "hidden" && (
        <footer className="panel-footer">
          <Button
            onClick={() => (image.missingFields.length > 0 ? setDialogOpen(true) : publish())}
            disabled={unfinished || pending}
            aria-describedby={unfinished ? reasonId : undefined}
          >
            {t("panel.publish")}
          </Button>
          {unfinished && (
            <p id={reasonId} className="panel-reason">
              {t("panel.notReady")}
            </p>
          )}
        </footer>
      )}

      <PublishDialog
        open={dialogOpen}
        missingFields={image.missingFields}
        onConfirm={publish}
        onCancel={() => setDialogOpen(false)}
      />
    </section>
  );
}

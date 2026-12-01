"use client";

import { useId } from "react";
import Image from "next/image";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Alert, Button } from "@digdir/designsystemet-react";
import { StatusTag } from "@/app/_components/status-tag";
import type { ExistingImage } from "@/modules/images";
import { useUploadQueue } from "./upload-queue";

// The Details panel of a duplicate row (UX-DR-32, Story 3.2): a context alert with the message, a link to
// the stored image in the Library, a card of that image (96 px thumbnail, title, status, visibility, price)
// and "Remove from this list". The card data came with the upload answer; nothing is read here. Titles and
// file names are untrusted and rendered as escaped React text.
export function DuplicateAlert({
  rowKey,
  filename,
  existing,
  closeHref,
  paidPrice,
}: {
  rowKey: string;
  filename: string;
  existing: ExistingImage;
  closeHref: string;
  paidPrice: string | null;
}) {
  const t = useTranslations("upload");
  const tLibrary = useTranslations("library");
  const titleId = useId();
  const router = useRouter();
  const { remove } = useUploadQueue();

  function removeRow() {
    remove(rowKey);
    router.replace(closeHref, { scroll: false });
  }

  const price =
    existing.priceTier === "free"
      ? tLibrary("free")
      : paidPrice
        ? tLibrary("access.pricePerLicence", { price: paidPrice })
        : tLibrary("paid");

  return (
    <section className="details-panel" aria-labelledby={titleId}>
      <header className="panel-header">
        <h2 id={titleId} className="panel-title">
          {filename}
        </h2>
        <p className="panel-file">{t("notAdded")}</p>
      </header>

      <Alert className="context-alert" data-color="warning" data-size="sm">
        <p>{t("rejected.duplicate", { name: filename })}</p>
        <NextLink href={`/library?image=${existing.id}`}>{t("duplicate.open")}</NextLink>
        <div className="existing-card">
          <span className="existing-card-thumb">
            <Image src={`/api/images/${existing.id}/thumbnail`} alt={existing.alt} width={96} height={96} unoptimized />
          </span>
          <div className="existing-card-text">
            <span className="existing-card-caption">{t("duplicate.inLibrary")}</span>
            <span className="existing-card-title">{existing.title?.trim() || t("untitled")}</span>
            <StatusTag state={existing.status}>{tLibrary(`tag.${existing.status}`)}</StatusTag>
            <dl className="existing-card-facts">
              <dt>{tLibrary("access.visibility")}</dt>
              <dd>{tLibrary(`visibility.${existing.visibility}`)}</dd>
              <dt>{tLibrary("access.price")}</dt>
              <dd className="price">{price}</dd>
            </dl>
          </div>
        </div>
        <Button variant="secondary" data-size="sm" onClick={removeRow}>
          {t("duplicate.remove")}
        </Button>
      </Alert>
    </section>
  );
}

import { Fragment } from "react";
import Image from "next/image";
import NextLink from "next/link";
import { Button } from "@digdir/designsystemet-react";
import { getTranslations } from "next-intl/server";
import type { ClientImage } from "@/modules/access";
import { CheckIcon } from "@/app/_components/shell/icons";
import { altFor } from "@/modules/images";
import { ClientDownloadButton } from "./client-download-button";
import { cameraName, formatDateTaken } from "./format";
import { LicenceTermsDialog } from "./licence-terms-dialog";

// What the panel offers under the image, one variant per access layout (UX-DR-34). The page builds it:
// - buyable (A2, A5): the licence option with its price, scope, terms and "License this image";
// - own (A3, A4, A6, A8, A10, A12): the licence card (the client's licence, or "Made for you" for an own
//   image with no licence, A4) and the download area;
// - free (A1): the licence card for a free first download and the download area with the terms note.
// `text` is the licence text "Read the licence terms" opens; null leaves the link out.
export type PanelLicence =
  | { kind: "buyable"; name: string; priceLabel: string; text: string | null }
  | { kind: "own"; name: string; priceLabel: string; line: string; text: string | null }
  | { kind: "free"; name: string; priceLabel: string; text: string | null };

type Field = { label: string; value: string | null };

// A key-value list without the empty fields; nothing when every field is empty.
function Fields({ fields }: { fields: Field[] }) {
  const present = fields.filter((field): field is { label: string; value: string } => Boolean(field.value?.trim()));
  if (present.length === 0) return null;
  return (
    <dl className="key-values">
      {present.map((field) => (
        <Fragment key={field.label}>
          <dt>{field.label}</dt>
          <dd>{field.value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

// The client Details panel (UX-DR-18, client variant; UX-DR-34): read-only. Title with the access status
// ("Your image" with the tick, "Free to download" or "Preview, up to 800 px"), the preview, the licence card
// or option (UX-DR-35) and the download area for an image the client may download, then "About the image"
// and "Technical details" with empty fields left out. An own image never offers a licence to buy. Never
// location, staff fields or other clients: ClientImage does not carry them (AD-6).
// All image text is untrusted and rendered as escaped React text.
export async function ClientDetailsPanel({ image, licence }: { image: ClientImage; licence: PanelLicence }) {
  const t = await getTranslations("findImages");
  const titleId = `panel-title-${image.id}`;
  const orientation =
    image.width === null || image.height === null
      ? null
      : image.width > image.height
        ? "landscape"
        : image.width < image.height
          ? "portrait"
          : "square";

  const about: Field[] = [
    { label: t("panel.description"), value: image.description },
    { label: t("panel.altText"), value: image.altText },
    { label: t("panel.dateTaken"), value: image.dateTaken ? formatDateTaken(image.dateTaken) : null },
    { label: t("panel.keywords"), value: image.keywords.join(", ") },
  ];
  const technical: Field[] = [
    { label: t("panel.camera"), value: cameraName(image.cameraMake, image.cameraModel) },
    { label: t("panel.lens"), value: image.lens },
    { label: t("panel.exposureTime"), value: image.exposureTime ? `${image.exposureTime} s` : null },
    { label: t("panel.aperture"), value: image.fNumber !== null ? `f/${image.fNumber}` : null },
    { label: t("panel.focalLength"), value: image.focalLength !== null ? `${image.focalLength} mm` : null },
    { label: t("panel.iso"), value: image.iso !== null ? String(image.iso) : null },
    {
      label: t("panel.pixelSize"),
      value:
        orientation && image.width !== null && image.height !== null
          ? t("panel.pixels", { width: image.width, height: image.height, orientation: t(`panel.orientation.${orientation}`) })
          : null,
    },
  ];
  const hasAbout = about.some((field) => field.value?.trim());
  const hasTechnical = technical.some((field) => field.value?.trim());

  return (
    <section className="details-panel" aria-labelledby={titleId}>
      <header className="panel-header">
        <h2 id={titleId} className="panel-title">
          {image.title}
        </h2>
        <p className="panel-file">
          {licence.kind === "own" ? (
            <span className="own-label">
              <CheckIcon className="own-tick-inline" />
              {t("status.own")}
            </span>
          ) : (
            t(licence.kind === "free" ? "status.free" : "status.buyable")
          )}
        </p>
      </header>

      <div className="panel-loupe">
        {image.width !== null && image.height !== null && (
          <Image src={`/api/images/${image.id}/preview`} alt={altFor(image)} width={image.width} height={image.height} unoptimized />
        )}
        {licence.kind === "own" && <CheckIcon className="own-tick" />}
      </div>

      <section className="licence-option" aria-label={t("licence.title")}>
        <p className="licence-option-head">
          <span className="licence-name">{licence.name}</span>
          <span className="visually-hidden"> — </span>
          <span className="price price-lg">{licence.priceLabel}</span>
        </p>
        <p className="licence-scope">
          {licence.kind === "buyable" ? t("licence.scope") : licence.kind === "own" ? licence.line : t("licence.freeFor")}
        </p>
        {licence.text && licence.kind !== "free" && <LicenceTermsDialog name={licence.name} text={licence.text} />}
        {licence.kind === "buyable" && (
          <Button asChild data-size="sm">
            <NextLink href={`/checkout?image=${image.id}`}>{t("licence.licenseImage")}</NextLink>
          </Button>
        )}
      </section>

      {licence.kind !== "buyable" && (
        <section className="download-area" aria-label={t("download.title")}>
          {licence.kind === "own" ? (
            <ClientDownloadButton imageId={image.id} />
          ) : (
            <>
              {/* A free first download records a licence, which arrives with Story 5.3: until then the
                  button is in place but does nothing (decision, 2026-11-30). */}
              <Button data-size="sm" aria-disabled="true" aria-describedby={`download-soon-${image.id}`}>
                {t("download.button")}
              </Button>
              <p id={`download-soon-${image.id}`} className="download-hint">
                {t("download.soon")}
              </p>
            </>
          )}
          {licence.kind === "free" && (
            // A div, not a p: the terms dialog renders a <dialog> with block content.
            <div className="download-note">
              {t("download.termsNote")}{" "}
              {licence.text && <LicenceTermsDialog name={licence.name} text={licence.text} label={t("licence.readTermsShort")} />}
            </div>
          )}
        </section>
      )}

      {hasAbout && (
        <section className="panel-section">
          <h3 className="section-title">{t("panel.about")}</h3>
          <Fields fields={about} />
        </section>
      )}

      {hasTechnical && (
        <section className="panel-section">
          <h3 className="section-title">{t("panel.technical")}</h3>
          <Fields fields={technical} />
        </section>
      )}
    </section>
  );
}

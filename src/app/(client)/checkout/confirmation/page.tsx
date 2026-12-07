import { Heading, Link, Paragraph } from "@digdir/designsystemet-react";
import NextLink from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageMain } from "@/app/_components/shell/shell";
import { visibleImageIds } from "@/modules/access";
import { requireContact } from "@/modules/auth";
import { formatPrice, getClientLicence } from "@/modules/licences";
import { formatOsloDateTime } from "@/modules/shared/time";
import { ClientDownloadButton } from "../../find-images/client-download-button";
import { ZipDownloadButton } from "../../find-images/zip-download-button";
import { downloadable, zipSelection } from "./zip-selection";

// The checkout confirmation (`/checkout/confirmation?licence=<id>&licence=<id>`, UX-DR-37): every licensed
// image with its Download, and a link back to Find images. A revoked licence's row says "Removed by the
// agency" instead of offering Download, and a row whose image the client cannot see offers none, by the
// Licences tab's rule, since the single download would refuse it. With more than one image whose licence is still
// active and that the client can see, "Download both as ZIP" or "Download all n as ZIP" sits at the top of
// the list (Story 5.8), by the same rule as the Licences tab's checkboxes; a revoked licence's image or one
// the client cannot see is left out of the ZIP, which would otherwise answer Not found. A licence of
// another client is left out; none of the client's own is Not found.
export default async function CheckoutConfirmationPage({ searchParams }: PageProps<"/checkout/confirmation">) {
  const actor = await requireContact();
  const t = await getTranslations("checkout");
  const params = await searchParams;
  const ids = [params.licence ?? []].flat();
  // At most 200 licences, so a long address cannot cause unbounded queries.
  const found = await Promise.all([...new Set(ids)].slice(0, 200).map((id) => getClientLicence(actor, id)));
  const licences = found.filter((licence) => licence !== null);
  if (licences.length === 0) notFound();
  const visible = await visibleImageIds(actor, licences.map((licence) => licence.imageId));
  const zipImageIds = zipSelection(licences, visible);

  return (
    <PageMain>
      <Heading level={1} className="page-title">
        {t("confirmation.title")}
      </Heading>
      <div className="checkout">
        <Paragraph>{t("confirmation.body")}</Paragraph>
        {zipImageIds.length > 1 && (
          <ZipDownloadButton
            imageIds={zipImageIds}
            label={zipImageIds.length === 2 ? t("confirmation.zipBoth") : t("confirmation.zipAll", { count: zipImageIds.length })}
          />
        )}
        <ul className="checkout-lines" aria-label={t("confirmation.lines")}>
          {licences.map((licence) => (
            <li key={licence.id} className="checkout-line cart-line">
              <span className="checkout-line-title">
                {licence.imageTitle}
                {licence.revoked && <span className="licence-removed">{t("confirmation.removed")}</span>}
              </span>
              <span className="checkout-line-licence">
                {licence.licenceTypeName} · {t("confirmation.licensed", { date: formatOsloDateTime(licence.createdAt) })}
              </span>
              <span className="price price-lg">{formatPrice(licence.priceMinor, licence.currency)}</span>
              {downloadable(licence, visible) && (
                <span className="cart-line-action">
                  <ClientDownloadButton imageId={licence.imageId} />
                </span>
              )}
            </li>
          ))}
        </ul>
        <Link asChild>
          <NextLink href="/find-images">{t("backToFindImages")}</NextLink>
        </Link>
      </div>
    </PageMain>
  );
}

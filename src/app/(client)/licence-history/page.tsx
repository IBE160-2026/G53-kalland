import { Checkbox, Heading, Link, Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@digdir/designsystemet-react";
import NextLink from "next/link";
import { getTranslations } from "next-intl/server";
import { EmptyState, PageMain } from "@/app/_components/shell/shell";
import { visibleImageIds } from "@/modules/access";
import { requireContact } from "@/modules/auth";
import { MAX_ZIP_IMAGES } from "@/modules/downloads";
import { formatPrice, listClientLicences } from "@/modules/licences";
import { formatOsloDateTime } from "@/modules/shared/time";
import { downloadable } from "../checkout/confirmation/zip-selection";
import { LicenceTermsDialog } from "../find-images/licence-terms-dialog";
import { LicenceZipSelection } from "./licence-zip-selection";

// The client's Licences tab (FR-33, UX-DR-40, UX-DR-47): every licence of the contact's client, newest
// first, from the facts stored with each licence. Never filtered by visibility; a title links to the image
// only while access says the client can still see it. The terms open in the version that was accepted. A
// licence the agency revoked stays, with "Removed by the agency" under its title (FR-25, S12).
// A row whose licence is active and whose image the client can see is an own image: it has a checkbox, and
// the ticked ones download as one ZIP (Story 5.8, FR-37).
// At /licence-history because the staff Licences tab owns /licences.
export default async function LicenceHistoryPage() {
  const actor = await requireContact();
  const t = await getTranslations("licenceHistory");
  const terms = await getTranslations("findImages.licence");
  const rows = await listClientLicences(actor);
  const visible = await visibleImageIds(actor, rows.map((row) => row.imageId));

  return (
    <PageMain>
      <Heading level={1} className="page-title">
        {t("title")}
      </Heading>
      {rows.length === 0 ? (
        <EmptyState
          text={t("empty")}
          action={
            <Link asChild>
              <NextLink href="/find-images">{t("emptyAction")}</NextLink>
            </Link>
          }
        />
      ) : (
        <LicenceZipSelection maxImages={MAX_ZIP_IMAGES}>
          <div className="licence-table-scroll">
            <Table className="licence-table" zebra>
              <caption className="visually-hidden">{t("caption")}</caption>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>{t("select")}</TableHeaderCell>
                  <TableHeaderCell>{t("image")}</TableHeaderCell>
                  <TableHeaderCell>{t("licenceType")}</TableHeaderCell>
                  <TableHeaderCell>{t("price")}</TableHeaderCell>
                  <TableHeaderCell>{t("date")}</TableHeaderCell>
                  <TableHeaderCell>{t("contact")}</TableHeaderCell>
                  <TableHeaderCell>{t("terms")}</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      {downloadable(row, visible) && (
                        <Checkbox
                          name="image"
                          value={row.imageId}
                          aria-label={t("selectImage", { title: row.imageTitle })}
                          // Not restored by the browser when Back reloads the page: a restore fires no event
                          // and can land after the ZIP button's read on mount (DW-18). Browsers honour this
                          // on checkboxes, though the HTML spec lists autocomplete for text fields only.
                          autoComplete="off"
                        />
                      )}
                    </TableCell>
                    <TableCell>
                      {visible.has(row.imageId) ? (
                        <Link asChild>
                          <NextLink href={`/find-images?image=${row.imageId}`}>{row.imageTitle}</NextLink>
                        </Link>
                      ) : (
                        row.imageTitle
                      )}
                      {row.revoked && <span className="licence-removed">{t("removed")}</span>}
                    </TableCell>
                    <TableCell>{row.licenceTypeName}</TableCell>
                    <TableCell>{row.priceMinor === 0 ? t("free") : formatPrice(row.priceMinor, row.currency)}</TableCell>
                    <TableCell>{formatOsloDateTime(row.createdAt)}</TableCell>
                    <TableCell>{row.contactName ?? t("byAgency")}</TableCell>
                    <TableCell>
                      <LicenceTermsDialog
                        name={row.licenceTypeName}
                        text={row.text}
                        label={terms("readTermsShort")}
                        ariaLabel={t("termsFor", { title: row.imageTitle })}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </LicenceZipSelection>
      )}
    </PageMain>
  );
}

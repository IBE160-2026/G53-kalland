import { Heading, Link, Table, Tag, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@digdir/designsystemet-react";
import NextLink from "next/link";
import { getTranslations } from "next-intl/server";
import { EmptyState, PageMain } from "@/app/_components/shell/shell";
import { listClientsForStaff } from "@/modules/accounts";
import { requireStaff } from "@/modules/auth";
import {
  formatPrice,
  hasLicenceLogFilters,
  LICENCE_LOG_PAGE_SIZE,
  licenceLogPageParam,
  listLicences,
  parseLicenceLogQuery,
  type LicenceLogFilters,
} from "@/modules/licences";
import { formatOsloDateTime } from "@/modules/shared/time";
import { LicenceFilters, type FilterClient } from "./licence-filters";
import { LicencesPagination } from "./licences-pagination";

// The staff Licences tab (FR-41, UX-DR-42, UX-DR-47): the transaction log, newest first and 50 a page, from
// the facts stored with each licence, narrowed by client, a date range and Paid only. The filters live only
// in the URL (`?client=&from=&to=&paid=1&page=`); bad values are dropped and a page past the end shows the
// last page. A free licence's price shows as "Free". The Status column says Active, or Revoked with who,
// when and why, plus "Credit flagged" for a revoked paid licence (FR-25, Story 5.7).
export default async function LicencesPage({ searchParams }: PageProps<"/licences">) {
  const actor = await requireStaff();
  const t = await getTranslations("licences");
  const params = await searchParams;
  // Every client for the Client filter, inactive ones marked, by name.
  const clients: FilterClient[] = (await listClientsForStaff(actor))
    .toSorted((a, b) => a.name.localeCompare(b.name, "nb"))
    .map((client) => ({ id: client.id, name: client.status === "inactive" ? t("filter.inactiveClient", { name: client.name }) : client.name }));
  const filters: LicenceLogFilters = parseLicenceLogQuery(params);
  // A client id that is no client is dropped like any other bad value.
  if (filters.client && !clients.some((client) => client.id === filters.client)) delete filters.client;
  const log = await listLicences(actor, { page: licenceLogPageParam.parse(params.page), filters });
  const filtering = hasLicenceLogFilters(filters);

  return (
    <PageMain>
      <Heading level={1} className="page-title">
        {t("title")}
      </Heading>
      {(log.total > 0 || filtering) && <LicenceFilters filters={filters} clients={clients} />}
      {log.total === 0 && filtering ? (
        <EmptyState
          // A status, so the no-match result of a filter change is announced.
          text={<span role="status">{t("noMatch")}</span>}
          action={
            <Link asChild>
              <NextLink href="/licences">{t("clearFilters")}</NextLink>
            </Link>
          }
        />
      ) : log.total === 0 ? (
        <EmptyState text={t("empty")} />
      ) : (
        <>
          <div className="licence-table-scroll">
            <Table className="licence-table" zebra>
              <caption className="visually-hidden">{t("caption")}</caption>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>{t("client")}</TableHeaderCell>
                  <TableHeaderCell>{t("contact")}</TableHeaderCell>
                  <TableHeaderCell>{t("image")}</TableHeaderCell>
                  <TableHeaderCell>{t("licenceType")}</TableHeaderCell>
                  <TableHeaderCell>{t("price")}</TableHeaderCell>
                  <TableHeaderCell>{t("source")}</TableHeaderCell>
                  <TableHeaderCell>{t("date")}</TableHeaderCell>
                  <TableHeaderCell>{t("status")}</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {log.rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>{row.clientName}</TableCell>
                    <TableCell>{row.contactName ?? t("noContact")}</TableCell>
                    <TableCell>{row.imageTitle}</TableCell>
                    <TableCell>{row.licenceTypeName}</TableCell>
                    <TableCell>{row.priceMinor === 0 ? t("free") : formatPrice(row.priceMinor, row.currency)}</TableCell>
                    <TableCell>{t(`sources.${row.source}`)}</TableCell>
                    <TableCell>{formatOsloDateTime(row.createdAt)}</TableCell>
                    <TableCell>
                      {row.revokedAt ? (
                        <div className="licence-status">
                          <span className="licence-status-tags">
                            <Tag data-color="danger" data-size="sm">
                              {t("statusRevoked")}
                            </Tag>
                            {row.creditFlagged && (
                              <Tag data-color="warning" data-size="sm">
                                {t("statusCreditFlagged")}
                              </Tag>
                            )}
                          </span>
                          <span className="licence-status-detail">
                            {t("statusRevokedBy", { name: row.revokedByName ?? "", date: formatOsloDateTime(row.revokedAt), reason: row.revokeReason ?? "" })}
                          </span>
                        </div>
                      ) : (
                        t("statusActive")
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <LicencesPagination filters={filters} page={log.page} pageCount={log.pageCount} pageSize={LICENCE_LOG_PAGE_SIZE} total={log.total} />
        </>
      )}
    </PageMain>
  );
}

"use client";

import { useTranslations } from "next-intl";
import { TablePagination } from "@/app/_components/table/table-pagination";
import type { LicenceLogFilters } from "@/modules/licences";
import { licencesHref } from "./licences-href";

// The Licences pager: every page link keeps the filters.
export function LicencesPagination({
  filters,
  page,
  pageCount,
  pageSize,
  total,
}: {
  filters: LicenceLogFilters;
  page: number;
  pageCount: number;
  pageSize: number;
  total: number;
}) {
  const t = useTranslations("licences");
  return (
    <TablePagination
      page={page}
      pageCount={pageCount}
      pageSize={pageSize}
      total={total}
      hrefFor={(to) => licencesHref(filters, to)}
      showing={(range) => t("showing", range)}
    />
  );
}

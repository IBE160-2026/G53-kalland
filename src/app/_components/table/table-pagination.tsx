"use client";

import NextLink from "next/link";
import { useTranslations } from "next-intl";
import { Pagination, usePagination } from "@digdir/designsystemet-react";

// The pager under a data table (Conventions: Lists): "Showing {from}–{to} of {total}" always, and the page
// links (Designsystemet pagination) only when there is more than one page. `hrefFor` gives the address of
// a page with the caller's filters kept; `showing` words the range in the caller's namespace.
export function TablePagination({
  page,
  pageCount,
  pageSize,
  total,
  hrefFor,
  showing,
}: {
  page: number;
  pageCount: number;
  pageSize: number;
  total: number;
  hrefFor: (page: number) => string;
  showing: (range: { from: number; to: number; total: number }) => string;
}) {
  const t = useTranslations("wall");
  const { pages, hasPrev, hasNext } = usePagination({ currentPage: page, totalPages: pageCount, showPages: 7 });
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <div className="table-pagination">
      <p className="table-pagination-count">{showing({ from, to, total })}</p>
      {pageCount > 1 && (
        <Pagination aria-label={t("pagination")}>
          <Pagination.List>
            <Pagination.Item>
              {hasPrev && (
                <Pagination.Button asChild variant="tertiary">
                  <NextLink href={hrefFor(page - 1)}>{t("previous")}</NextLink>
                </Pagination.Button>
              )}
            </Pagination.Item>
            {pages.map(({ page: number, itemKey }) => (
              <Pagination.Item key={itemKey}>
                {typeof number === "number" && (
                  <Pagination.Button asChild aria-current={number === page ? "page" : undefined}>
                    <NextLink href={hrefFor(number)} aria-label={t("pageLabel", { n: number })}>
                      {number}
                    </NextLink>
                  </Pagination.Button>
                )}
              </Pagination.Item>
            ))}
            <Pagination.Item>
              {hasNext && (
                <Pagination.Button asChild variant="tertiary">
                  <NextLink href={hrefFor(page + 1)}>{t("next")}</NextLink>
                </Pagination.Button>
              )}
            </Pagination.Item>
          </Pagination.List>
        </Pagination>
      )}
    </div>
  );
}

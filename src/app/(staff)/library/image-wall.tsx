"use client";

import NextLink from "next/link";
import { useTranslations } from "next-intl";
import { Chip } from "@digdir/designsystemet-react";
import { StatusTag } from "@/app/_components/status-tag";
import { Wall, WallTile } from "@/app/_components/wall/wall";
import type { LibraryItem, LibraryQuery } from "@/modules/images";
import { libraryHref } from "./library-href";

// One active search or filter on the toolbar, with the address that clears it alone.
export type ActiveFilterChip = { key: string; label: string; href: string };

// The active search and filters as removable chips (UX-DR-11), on the wall's toolbar or above the
// no-match state. Each is a link, so leaving unsaved edits in the Details panel asks first.
export function ActiveFilters({ chips }: { chips: ActiveFilterChip[] }) {
  const t = useTranslations("library.filter");
  return (
    <ul className="filter-chips active-filters" aria-label={t("active")}>
      {chips.map((chip) => (
        <li key={chip.key}>
          <Chip.Removable asChild aria-label={t("remove", { label: chip.label })}>
            <NextLink href={chip.href} scroll={false}>
              {chip.label}
            </NextLink>
          </Chip.Removable>
        </li>
      ))}
    </ul>
  );
}

// One Library tile (UX-DR-13): status tags on the image, and the meta line (visibility and price).
function Tile({ item, href, selected, paidPrice }: { item: LibraryItem; href: string; selected: boolean; paidPrice: string | null }) {
  const t = useTranslations("library");
  // Public, the restricted list's client names, or Internal only (restricted without clients behaves as
  // internal, S4); then the price.
  const visibility =
    item.visibility === "public"
      ? t("visibility.public")
      : item.visibility === "restricted" && item.clientNames.length > 0
        ? item.clientNames.join(", ")
        : t("visibility.internal");
  const price = item.priceTier === "free" ? t("free") : (paidPrice ?? t("paid"));
  return (
    <WallTile
      imageId={item.id}
      href={href}
      selected={selected}
      width={item.width}
      height={item.height}
      showImage={item.processingState !== "uploading"}
      overlay={
        <span className="wall-tile-tags">
          <StatusTag state={item.status}>{t(`tag.${item.status}`)}</StatusTag>
          {item.processingState !== "ready" && <StatusTag state={item.processingState}>{t(`tag.${item.processingState}`)}</StatusTag>}
        </span>
      }
      title={item.title}
      meta={
        <>
          <span>{visibility}</span>
          <span className="visually-hidden">, </span>
          <span aria-hidden="true"> · </span>
          <span className="price">{price}</span>
        </>
      }
    />
  );
}

// The Library wall (UX-DR-11): count and active-filter chips, justified rows newest first, pagination
// below. Every link keeps the search and the filters.
export function ImageWall({
  items,
  total,
  page,
  pageCount,
  selectedId,
  paidPrice,
  query,
  chips,
}: {
  items: LibraryItem[];
  total: number;
  page: number;
  pageCount: number;
  selectedId?: string;
  paidPrice: string | null;
  query: LibraryQuery;
  chips: ActiveFilterChip[];
}) {
  const hrefFor = (to: number, image?: string) => libraryHref(query, { page: to, image });
  return (
    <Wall
      total={total}
      page={page}
      pageCount={pageCount}
      selectedId={selectedId}
      hrefFor={hrefFor}
      toolbar={chips.length > 0 ? <ActiveFilters chips={chips} /> : undefined}
    >
      {items.map((item) => (
        <Tile key={item.id} item={item} href={hrefFor(page, item.id)} selected={item.id === selectedId} paidPrice={paidPrice} />
      ))}
    </Wall>
  );
}

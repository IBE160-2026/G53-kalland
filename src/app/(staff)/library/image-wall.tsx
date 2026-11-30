"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { StatusTag } from "@/app/_components/status-tag";
import { ActiveFilters, type ActiveFilterChip } from "@/app/_components/wall/active-filters";
import { Wall, WallTile } from "@/app/_components/wall/wall";
import type { LibraryItem, LibraryQuery } from "@/modules/images";
import { libraryHref } from "./library-href";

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
      // The Library list carries no alt text, so the tile uses the title (never empty).
      alt={item.title}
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

// The Library wall (UX-DR-11): count, active-filter chips and the captions switch, justified rows newest
// first, pagination below, and the selected image's Details panel. Every link keeps the search and the filters.
export function ImageWall({
  items,
  total,
  page,
  pageCount,
  selectedId,
  paidPrice,
  query,
  chips,
  details,
  showCaptions,
}: {
  items: LibraryItem[];
  total: number;
  page: number;
  pageCount: number;
  selectedId?: string;
  paidPrice: string | null;
  query: LibraryQuery;
  chips: ActiveFilterChip[];
  details?: ReactNode;
  showCaptions: boolean;
}) {
  const hrefFor = (to: number, image?: string) => libraryHref(query, { page: to, image });
  return (
    <Wall
      total={total}
      page={page}
      pageCount={pageCount}
      selectedId={selectedId}
      selectedOnPage={items.some((item) => item.id === selectedId)}
      hrefFor={hrefFor}
      toolbar={chips.length > 0 ? <ActiveFilters chips={chips} /> : undefined}
      details={details}
      showCaptions={showCaptions}
    >
      {items.map((item) => (
        <Tile key={item.id} item={item} href={hrefFor(page, item.id)} selected={item.id === selectedId} paidPrice={paidPrice} />
      ))}
    </Wall>
  );
}

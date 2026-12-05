"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CheckIcon } from "@/app/_components/shell/icons";
import { ActiveFilters, type ActiveFilterChip } from "@/app/_components/wall/active-filters";
import { Wall, WallTile } from "@/app/_components/wall/wall";
import type { ClientQuery } from "@/modules/access";
import { clientHref, type ClientWallBase } from "../client-href";

// What a client tile shows. The page builds it from the ClientImage and the contact's cart, with the price
// already formatted.
export type ClientTile = {
  id: string;
  title: string;
  alt: string;
  width: number | null;
  height: number | null;
  own: boolean;
  inCart: boolean;
  priceLabel: string;
};

// One client tile (UX-DR-13): an own image gets the tick on the image and "Yours to download"; every other
// tile "In cart" when it is in the contact's cart, else its price ("90 USD") or "Free". The walls and the
// Overview's sections use it.
export function ClientWallTile({ tile, href, selected }: { tile: ClientTile; href: string; selected: boolean }) {
  const t = useTranslations("findImages");
  const tCart = useTranslations("cart");
  return (
    <WallTile
      imageId={tile.id}
      href={href}
      selected={selected}
      width={tile.width}
      height={tile.height}
      showImage
      overlay={tile.own ? <CheckIcon className="own-tick" /> : undefined}
      title={tile.title}
      alt={tile.alt}
      meta={
        tile.own ? (
          <span className="own-label">
            <CheckIcon className="own-tick-inline" />
            {t("yoursToDownload")}
          </span>
        ) : tile.inCart ? (
          <span className="in-cart-label">{tCart("inCart")}</span>
        ) : (
          <span className="price">{tile.priceLabel}</span>
        )
      }
    />
  );
}

// The Find images and My images wall (FR-28; UX-DR-13, UX-DR-15, UX-DR-16): count, active-filter chips
// and the captions switch, then the tiles and the selected image's client Details panel. Every link keeps
// the search and the filters.
export function ClientWall({
  base,
  query,
  chips,
  tiles,
  total,
  page,
  pageCount,
  selectedId,
  details,
  showCaptions,
}: {
  base: ClientWallBase;
  query: ClientQuery;
  chips: ActiveFilterChip[];
  tiles: ClientTile[];
  total: number;
  page: number;
  pageCount: number;
  selectedId?: string;
  details?: ReactNode;
  showCaptions: boolean;
}) {
  const hrefFor = (to: number, image?: string) => clientHref(base, query, { page: to, image });
  return (
    <Wall
      total={total}
      page={page}
      pageCount={pageCount}
      selectedId={selectedId}
      selectedOnPage={tiles.some((tile) => tile.id === selectedId)}
      hrefFor={hrefFor}
      toolbar={chips.length > 0 ? <ActiveFilters chips={chips} /> : undefined}
      details={details}
      showCaptions={showCaptions}
    >
      {tiles.map((tile) => (
        <ClientWallTile key={tile.id} tile={tile} href={hrefFor(page, tile.id)} selected={tile.id === selectedId} />
      ))}
    </Wall>
  );
}

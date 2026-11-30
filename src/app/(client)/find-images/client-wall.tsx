"use client";

import { useTranslations } from "next-intl";
import { CheckIcon } from "@/app/_components/shell/icons";
import { ActiveFilters, type ActiveFilterChip } from "@/app/_components/wall/active-filters";
import { Wall, WallTile } from "@/app/_components/wall/wall";
import type { ClientQuery } from "@/modules/access";
import { clientHref, type ClientWallBase } from "../client-href";

// What a client tile shows. The page builds it from the ClientImage, with the price already formatted.
export type ClientTile = { id: string; title: string; alt: string; width: number | null; height: number | null; own: boolean; priceLabel: string };

// The Find images and My images wall (FR-28; UX-DR-13, UX-DR-15, UX-DR-16): count and active-filter
// chips, then the tiles. An own image gets the tick on the image and "Yours to download"; every other tile
// its price ("90 USD") or "Free". Every link keeps the search and the filters.
export function ClientWall({
  base,
  query,
  chips,
  tiles,
  total,
  page,
  pageCount,
  selectedId,
}: {
  base: ClientWallBase;
  query: ClientQuery;
  chips: ActiveFilterChip[];
  tiles: ClientTile[];
  total: number;
  page: number;
  pageCount: number;
  selectedId?: string;
}) {
  const t = useTranslations("findImages");
  const hrefFor = (to: number, image?: string) => clientHref(base, query, { page: to, image });
  return (
    <Wall
      total={total}
      page={page}
      pageCount={pageCount}
      selectedId={selectedId}
      hrefFor={hrefFor}
      toolbar={chips.length > 0 ? <ActiveFilters chips={chips} /> : undefined}
    >
      {tiles.map((tile) => (
        <WallTile
          key={tile.id}
          imageId={tile.id}
          href={hrefFor(page, tile.id)}
          selected={tile.id === selectedId}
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
            ) : (
              <span className="price">{tile.priceLabel}</span>
            )
          }
        />
      ))}
    </Wall>
  );
}

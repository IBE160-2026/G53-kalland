"use client";

import { createContext, useContext, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Image from "next/image";
import NextLink from "next/link";
import { useTranslations } from "next-intl";
import { Link, Pagination, usePagination } from "@digdir/designsystemet-react";
import { useInlineDetails } from "../use-inline-details";
import { CaptionsSwitch } from "./captions-switch";

// The address of a wall page, with the image selected in the Details panel if any (`?image=&page=`).
export type WallHref = (page: number, imageId?: string) => string;

const DETAILS_ID = "wall-details";

// Inline details with "Close details" (UX-DR-19): a list item under the selected tile, or a block above
// the tiles when the selected image is not on this page (pagination keeps the selection).
function InlineDetails({ as: Tag, closeHref, children }: { as: "li" | "div"; closeHref: string; children: ReactNode }) {
  const t = useTranslations("wall");
  return (
    <Tag className="wall-details" id={DETAILS_ID}>
      <Link asChild className="wall-details-close">
        <NextLink href={closeHref} scroll={false}>
          {t("closeDetails")}
        </NextLink>
      </Link>
      {children}
    </Tag>
  );
}

// Brings a selected tile back on screen when the new layout (a full row at ≤ 1240 px, the panel beside the
// wall above) moved it off; focus stays on it. The scroll has no behaviour of its own, so it follows the CSS
// scroll-behavior, which is never smooth with reduced motion (globals.css).
function reveal(item: HTMLElement | null) {
  item?.scrollIntoView({ block: "nearest" });
}

// What a tile needs from its wall: whether details are inline (≤ 1240 px), and then the details and the
// address that closes them.
const WallContext = createContext<{ inline: boolean; details?: ReactNode; closeHref: string }>({ inline: false, closeHref: "" });

// One tile frame (UX-DR-13): a link that selects the image, at its own aspect ratio, with what the caller
// draws on the image (tags, tick) and the caption's title and meta line. It is a toggle button to assistive
// technology (`aria-pressed`; Space works like Enter) but stays a link, so the Library's unsaved-changes
// guard catches it like any other link. At ≤ 1240 px it also carries `aria-expanded`; selected, it takes a
// full row with the preview, its details follow in the next list item, and selecting it again closes them
// (UX-DR-19). Titles are untrusted text, rendered escaped.
export function WallTile({
  imageId,
  href,
  selected,
  width,
  height,
  showImage,
  overlay,
  title,
  alt,
  meta,
}: {
  imageId: string;
  href: string;
  selected: boolean;
  width: number | null;
  height: number | null;
  showImage: boolean;
  overlay?: ReactNode;
  title: string;
  // The image's alt attribute (NFR-5a): never empty, no image is presented as decorative.
  alt: string;
  meta: ReactNode;
}) {
  const { inline, details, closeHref } = useContext(WallContext);
  const expanded = inline && selected;
  const w = width ?? 1;
  const h = height ?? 1;
  const ratio = w / h;
  const itemRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (selected) reveal(itemRef.current);
  }, [selected, expanded]);

  function onKeyDown(event: KeyboardEvent<HTMLAnchorElement>) {
    // Once per press, like a button: a held Space repeats keydown.
    if (event.key !== " " || event.repeat) return;
    event.preventDefault();
    event.currentTarget.click();
  }

  return (
    <>
      <li
        ref={itemRef}
        className="wall-tile"
        data-expanded={expanded || undefined}
        // Expanded, the tile takes the whole row (CSS); an inline basis would override it.
        style={expanded ? undefined : { flexGrow: ratio, flexBasis: `calc(var(--wall-row-height) * ${ratio})` }}
      >
        <NextLink
          href={expanded ? closeHref : href}
          scroll={false}
          className="wall-tile-link"
          role="button"
          aria-pressed={selected}
          aria-expanded={inline ? selected : undefined}
          aria-controls={expanded ? DETAILS_ID : undefined}
          data-image-id={imageId}
          onKeyDown={onKeyDown}
        >
          <span className="wall-tile-image" style={{ aspectRatio: `${w} / ${h}` }}>
            {showImage && width !== null && (
              <Image
                src={`/api/images/${imageId}/${expanded ? "preview" : "thumbnail"}`}
                alt={alt}
                width={w}
                height={h}
                unoptimized
                // The preview sizes the full row only once it has loaded.
                onLoad={expanded ? () => reveal(itemRef.current) : undefined}
              />
            )}
            {overlay}
          </span>
          <span className="wall-tile-caption">
            <span className="wall-tile-title">{title}</span>
            <span className="wall-tile-meta">{meta}</span>
          </span>
        </NextLink>
      </li>
      {expanded && details && (
        <InlineDetails as="li" closeHref={closeHref}>
          {details}
        </InlineDetails>
      )}
    </>
  );
}

function WallPagination({ page, pageCount, selectedId, hrefFor }: { page: number; pageCount: number; selectedId?: string; hrefFor: WallHref }) {
  const t = useTranslations("wall");
  const { pages, hasPrev, hasNext } = usePagination({ currentPage: page, totalPages: pageCount, showPages: 7 });
  return (
    <Pagination aria-label={t("pagination")} className="wall-pagination">
      <Pagination.List>
        <Pagination.Item>
          {hasPrev && (
            <Pagination.Button asChild variant="tertiary">
              <NextLink href={hrefFor(page - 1, selectedId)}>{t("previous")}</NextLink>
            </Pagination.Button>
          )}
        </Pagination.Item>
        {pages.map(({ page: number, itemKey }) => (
          <Pagination.Item key={itemKey}>
            {typeof number === "number" && (
              <Pagination.Button asChild aria-current={number === page ? "page" : undefined}>
                <NextLink href={hrefFor(number, selectedId)} aria-label={t("pageLabel", { n: number })}>
                  {number}
                </NextLink>
              </Pagination.Button>
            )}
          </Pagination.Item>
        ))}
        <Pagination.Item>
          {hasNext && (
            <Pagination.Button asChild variant="tertiary">
              <NextLink href={hrefFor(page + 1, selectedId)}>{t("next")}</NextLink>
            </Pagination.Button>
          )}
        </Pagination.Item>
      </Pagination.List>
    </Pagination>
  );
}

// An image wall (UX-DR-11, UX-DR-17, UX-DR-19, UX-DR-49): the toolbar (count, the caller's active-filter
// chips, the "Show captions" switch), justified rows of <WallTile>s newest first, pagination below, and the
// selected image's `details`: beside the wall above 1240 px, inline under its tile at ≤ 1240 px. Closing
// inline details leaves focus on the tile it belonged to. `showCaptions` is the user's stored choice.
export function Wall({
  total,
  page,
  pageCount,
  selectedId,
  selectedOnPage,
  hrefFor,
  toolbar,
  details,
  showCaptions,
  children,
}: {
  total: number;
  page: number;
  pageCount: number;
  selectedId?: string;
  // Whether the selected image has a tile on this page.
  selectedOnPage: boolean;
  hrefFor: WallHref;
  toolbar?: ReactNode;
  details?: ReactNode;
  showCaptions: boolean;
  children: ReactNode;
}) {
  const t = useTranslations("wall");
  const inline = useInlineDetails();
  const [captions, setCaptions] = useState(showCaptions);
  const listRef = useRef<HTMLUListElement>(null);

  // Inline details just closed (Close details, the tile again, or Discard in the Unsaved dialog): their
  // controls are gone and focus fell to the page, so it goes back to the tile.
  const lastSelected = useRef(selectedId);
  useEffect(() => {
    const previous = lastSelected.current;
    lastSelected.current = selectedId;
    if (!inline || !previous || selectedId) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    listRef.current?.querySelector<HTMLElement>(`[data-image-id="${CSS.escape(previous)}"]`)?.focus();
  }, [inline, selectedId]);

  return (
    <div className="library" data-panel={details && !inline ? "open" : undefined}>
      <div className="wall" data-captions={captions ? undefined : "off"}>
        <div className="wall-toolbar">
          {/* A status, so a new count after a search or filter change is announced. */}
          <p className="wall-count" role="status">
            {t("count", { n: total })}
          </p>
          {toolbar}
          <CaptionsSwitch checked={captions} onChange={setCaptions} />
        </div>
        {inline && details && !selectedOnPage && (
          <InlineDetails as="div" closeHref={hrefFor(page)}>
            {details}
          </InlineDetails>
        )}
        <WallContext value={{ inline, details, closeHref: hrefFor(page) }}>
          <ul className="wall-tiles" aria-label={t("label")} ref={listRef}>
            {children}
          </ul>
        </WallContext>
        {pageCount > 1 && <WallPagination page={page} pageCount={pageCount} selectedId={selectedId} hrefFor={hrefFor} />}
      </div>
      {!inline && details}
    </div>
  );
}

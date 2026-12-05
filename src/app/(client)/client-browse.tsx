import { Heading, Link } from "@digdir/designsystemet-react";
import NextLink from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { CheckIcon } from "@/app/_components/shell/icons";
import { EmptyState, PageMain } from "@/app/_components/shell/shell";
import { ContextSidebar } from "@/app/_components/shell/sidebar";
import { ActiveFilters, type ActiveFilterChip } from "@/app/_components/wall/active-filters";
import { formatDay } from "@/app/_components/wall/format-day";
import { getDb } from "@/db/client";
import {
  countOwnImages,
  getClientImage,
  listClientImages,
  parseClientQuery,
  type ClientFilters,
  type ClientImage,
  type ClientQuery,
} from "@/modules/access";
import { getShowCaptions } from "@/modules/accounts";
import type { Actor } from "@/modules/auth";
import { cartTotal, currentLicenceText, currentLicenceType, formatPrice, getActiveImageLicence, listCart, type CartLine } from "@/modules/licences";
import { altFor } from "@/modules/images";
import { clientHref, clientPageParam, type ClientWallBase } from "./client-href";
import { ClientFilterSidebar } from "./client-filters";
import { ClientDetailsPanel, type PanelLicence } from "./find-images/client-details-panel";
import { ClientWall, type ClientTile } from "./find-images/client-wall";

type Translate = Awaited<ReturnType<typeof getTranslations>>;

function priceLabel(image: ClientImage, free: string): string {
  return image.price === "free" ? free : formatPrice(image.price.priceMinor, image.price.currency);
}

const licenceDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });

// What the panel offers for the selected image, by its access layout (UX-DR-34): the licence option of a
// buyable image with the contact's cart, the licence card of an own image (the client's active licence, or
// "Made for you" for an own image with no licence, A4), or the free card of a public free image (A1). Name
// and terms of a free or buyable image are the current licence type's, the same type access prices paid
// images by; an own image's come from the client's licence. Nothing comes from the request.
async function panelLicence(t: Translate, actor: Actor, image: ClientImage, cart: CartLine[]): Promise<PanelLicence> {
  const db = getDb();
  const type = await currentLicenceType(db);
  const free = t("findImages.free");
  if (image.own) {
    const held = await getActiveImageLicence(actor, image.id);
    if (held) {
      return {
        kind: "own",
        name: held.licenceTypeName,
        priceLabel: held.priceMinor === 0 ? free : formatPrice(held.priceMinor, held.currency),
        line: t("findImages.licence.licensedOn", { date: licenceDate.format(held.createdAt) }),
        text: held.text,
        grantsOnDownload: false,
      };
    }
  }
  const text = type ? ((await currentLicenceText(db, type.id))?.body ?? null) : null;
  // Own with no licence (A4): its first download records a free licence under the current terms (Story 5.3).
  if (image.own) {
    return { kind: "own", name: type?.name ?? "", priceLabel: free, line: t("findImages.licence.madeFor"), text, grantsOnDownload: true };
  }
  if (image.price === "free") return { kind: "free", name: type?.name ?? "", priceLabel: free, text };
  return {
    kind: "buyable",
    name: type?.name ?? "",
    priceLabel: formatPrice(image.price.priceMinor, image.price.currency),
    text,
    cart: { inCart: cart.some((line) => line.imageId === image.id), count: cart.length, totalLabel: cartTotal(cart) },
  };
}

// The active search and filters as toolbar chips, each with the address that clears it alone (page 1, no
// image selected).
function activeChips(t: Translate, base: ClientWallBase, query: ClientQuery): ActiveFilterChip[] {
  const { q, filters } = query;
  const without = (change: Partial<ClientQuery>) => clientHref(base, { ...query, ...change });
  const rest = (change: Partial<ClientFilters>) => without({ filters: { ...filters, ...change } });
  const chips: ActiveFilterChip[] = [];
  if (q) chips.push({ key: "q", label: t("client.filter.searchChip", { q }), href: without({ q: "" }) });
  if (filters.own) chips.push({ key: "own", label: t("client.filter.onlyMine"), href: rest({ own: false }) });
  for (const price of filters.price) {
    chips.push({ key: `price-${price}`, label: t(`client.filter.${price}`), href: rest({ price: filters.price.filter((p) => p !== price) }) });
  }
  for (const key of ["from", "to"] as const) {
    const day = filters[key];
    if (!day) continue;
    const others: ClientFilters = { ...filters };
    delete others[key];
    chips.push({
      key,
      label: t(key === "from" ? "client.filter.fromChip" : "client.filter.toChip", { date: formatDay(day) }),
      href: without({ filters: others }),
    });
  }
  return chips;
}

// The shared body of Find images and My images (FR-28, FR-29, UX-DR-39): the Filters sidebar with the
// own-image count, the wall narrowed by the header search (`?q=`) and the filters, which live only in the
// URL, and the client Details panel of the image selected in the URL (`?image=<id>&page=<n>`). My images
// is the same wall with "Only my images" always on and not offered. Everything comes from access (AD-6);
// an image the client may not see, a non-own image on My images, or a bad id gives the Not found page (404).
export async function ClientBrowse({
  actor,
  base,
  params,
}: {
  actor: Actor;
  base: ClientWallBase;
  params: Record<string, string | string[] | undefined>;
}) {
  const t = await getTranslations();
  const mine = base === "/my-images";
  const parsed = parseClientQuery(params);
  // My images ignores an `own` param: it is always on there, so its links never carry it.
  const query: ClientQuery = mine ? { q: parsed.q, filters: { ...parsed.filters, own: false } } : parsed;

  let selected: ClientImage | null = null;
  if (params.image !== undefined) {
    const imageId = z.string().safeParse(params.image);
    selected = imageId.success ? await getClientImage(actor, imageId.data) : null;
    if (!selected || (mine && !selected.own)) notFound();
  }
  const [list, ownCount, showCaptions, cart] = await Promise.all([
    listClientImages(actor, {
      page: clientPageParam.parse(params.page),
      q: query.q,
      filters: mine ? { ...query.filters, own: true } : query.filters,
    }),
    countOwnImages(actor),
    getShowCaptions(actor.userId),
    listCart(actor),
  ]);
  const inCart = new Set(cart.map((line) => line.imageId));
  const free = t("findImages.free");
  const tiles: ClientTile[] = list.items.map((image) => ({
    id: image.id,
    title: image.title,
    alt: altFor(image),
    width: image.width,
    height: image.height,
    own: image.own,
    inCart: inCart.has(image.id),
    priceLabel: priceLabel(image, free),
  }));
  const licence = selected ? await panelLicence(t, actor, selected, cart) : null;
  const chips = activeChips(t, base, query);
  const filtering = chips.length > 0;

  return (
    <>
      <ContextSidebar label={t("client.filters")} toggleLabel={t("client.filtersToggle")}>
        <h2 className="sidebar-heading">{t("client.filters")}</h2>
        {(list.total > 0 || filtering) && <ClientFilterSidebar base={base} query={query} showOwn={!mine} />}
        <p className="own-count">
          {ownCount > 0 && <CheckIcon className="own-tick-inline" />}
          <span>{t("client.filter.ownCount", { n: ownCount })}</span>
        </p>
      </ContextSidebar>
      <PageMain>
        <Heading level={1} className="visually-hidden">
          {t(mine ? "myImages.title" : "findImages.title")}
        </Heading>
        {list.total === 0 && filtering ? (
          <div className="library-no-match">
            <ActiveFilters chips={chips} />
            <EmptyState
              // A status, so the no-match result of a search or filter change is announced.
              text={<span role="status">{t("client.noMatch")}</span>}
              action={
                <Link asChild>
                  <NextLink href={base}>{t("client.clearFilters")}</NextLink>
                </Link>
              }
            />
          </div>
        ) : list.total === 0 && mine ? (
          <EmptyState
            text={t("myImages.empty")}
            action={
              <Link asChild>
                <NextLink href="/find-images">{t("myImages.findLink")}</NextLink>
              </Link>
            }
          />
        ) : list.total === 0 ? (
          <EmptyState text={t("findImages.empty")} />
        ) : (
          <ClientWall
            base={base}
            query={query}
            chips={chips}
            tiles={tiles}
            total={list.total}
            page={list.page}
            pageCount={list.pageCount}
            selectedId={selected?.id}
            details={selected && licence ? <ClientDetailsPanel key={selected.id} image={selected} licence={licence} /> : undefined}
            showCaptions={showCaptions}
          />
        )}
      </PageMain>
    </>
  );
}

import { Heading, Link } from "@digdir/designsystemet-react";
import NextLink from "next/link";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ContextSidebar } from "@/app/_components/shell/sidebar";
import { EmptyState, PageMain } from "@/app/_components/shell/shell";
import { ActiveFilters, type ActiveFilterChip } from "@/app/_components/wall/active-filters";
import { formatDay } from "@/app/_components/wall/format-day";
import { getShowCaptions, listClientsForStaff } from "@/modules/accounts";
import { requireStaff } from "@/modules/auth";
import {
  LIBRARY_PRICE_TIERS,
  LIBRARY_PROCESSING_STATES,
  LIBRARY_STATUSES,
  LIBRARY_VISIBILITIES,
  listLibrary,
  parseLibraryQuery,
  type LibraryFilters,
  type LibraryQuery,
} from "@/modules/images";
import { DetailsPanel } from "./details-panel";
import { FilterSidebar, type FilterClient, type FilterGroup } from "./filters";
import { ImageWall } from "./image-wall";
import { imagePageHref, libraryHref, libraryPageParam } from "./library-href";
import { loadImageDetails, loadPaidPrice } from "./load-image";

type Translate = Awaited<ReturnType<typeof getTranslations<"library">>>;

function filterGroups(t: Translate): FilterGroup[] {
  return [
    { key: "status", legend: t("filter.status"), options: LIBRARY_STATUSES.map((value) => ({ value, label: t(`tag.${value}`) })) },
    { key: "processing", legend: t("filter.processing"), options: LIBRARY_PROCESSING_STATES.map((value) => ({ value, label: t(`tag.${value}`) })) },
    { key: "visibility", legend: t("filter.visibility"), options: LIBRARY_VISIBILITIES.map((value) => ({ value, label: t(`visibility.${value}`) })) },
    { key: "price", legend: t("filter.price"), options: LIBRARY_PRICE_TIERS.map((value) => ({ value, label: t(value) })) },
  ];
}

// The active search and filters as toolbar chips, each with the address that clears it alone (page 1,
// no image selected).
function activeChips(t: Translate, query: LibraryQuery, groups: FilterGroup[], clients: FilterClient[]): ActiveFilterChip[] {
  const { q, filters } = query;
  const without = (change: Partial<LibraryQuery>) => libraryHref({ ...query, ...change });
  const chips: ActiveFilterChip[] = [];
  if (q) chips.push({ key: "q", label: t("filter.searchChip", { q }), href: without({ q: "" }) });
  for (const group of groups) {
    const values: string[] = filters[group.key];
    for (const option of group.options.filter((o) => values.includes(o.value))) {
      const rest = { ...filters, [group.key]: values.filter((v) => v !== option.value) } as LibraryFilters;
      chips.push({ key: `${group.key}-${option.value}`, label: option.label, href: without({ filters: rest }) });
    }
  }
  for (const key of ["client", "from", "to"] as const) {
    const value = filters[key];
    if (!value) continue;
    const rest: LibraryFilters = { ...filters };
    delete rest[key];
    const label =
      key === "client"
        ? t("filter.clientChip", { name: clients.find((c) => c.id === value)?.name ?? t("filter.unknownClient") })
        : t(key === "from" ? "filter.fromChip" : "filter.toChip", { date: formatDay(value) });
    chips.push({ key, label, href: without({ filters: rest }) });
  }
  return chips;
}

// Staff landing page: the Library wall, newest first, narrowed by the header search (`?q=`) and the
// sidebar filters, which live only in the URL; and the Details panel of the image selected in the URL
// (`?image=<id>&page=<n>`), so the panel is server-rendered and survives a reload: the image, its
// editable fields and how its metadata was made (Story 3.4). A page past the end shows the last page.
export default async function LibraryPage({ searchParams }: PageProps<"/library">) {
  const actor = await requireStaff();
  const t = await getTranslations("library");
  const params = await searchParams;
  const imageId = z.uuid().safeParse(params.image);
  const query = parseLibraryQuery(params);
  const library = await listLibrary(actor, { page: libraryPageParam.parse(params.page), q: query.q, filters: query.filters });
  const [selected, showCaptions] = await Promise.all([
    imageId.success ? loadImageDetails(actor, imageId.data) : null,
    getShowCaptions(actor.userId),
  ]);
  const paidPrice = selected ? selected.paidPrice : await loadPaidPrice();
  // Every client for the Client filter, inactive ones marked, by name.
  const clients: FilterClient[] = (await listClientsForStaff(actor))
    .toSorted((a, b) => a.name.localeCompare(b.name, "nb"))
    .map((client) => ({ id: client.id, name: client.status === "inactive" ? t("filter.inactiveClient", { name: client.name }) : client.name }));
  const groups = filterGroups(t);
  const chips = activeChips(t, query, groups, clients);
  // Filters show once the library has images; with a search or filter set they stay, so they can be undone.
  const filtering = chips.length > 0;

  return (
    <>
      <ContextSidebar label={t("filters")} toggleLabel={t("filtersToggle")}>
        <h2 className="sidebar-heading">{t("filters")}</h2>
        {library.total === 0 && !filtering ? (
          <p className="muted">{t("filtersEmpty")}</p>
        ) : (
          <FilterSidebar query={query} groups={groups} clients={clients} />
        )}
      </ContextSidebar>
      <PageMain>
        <Heading level={1} className="visually-hidden">
          {t("title")}
        </Heading>
        {library.total === 0 && filtering ? (
          <div className="library-no-match">
            <ActiveFilters chips={chips} />
            <EmptyState
              // A status, so the no-match result of a search or filter change is announced.
              text={<span role="status">{t("noMatch")}</span>}
              action={
                <Link asChild>
                  <NextLink href="/library">{t("clearFilters")}</NextLink>
                </Link>
              }
            />
          </div>
        ) : library.total === 0 ? (
          <EmptyState
            text={t("empty")}
            action={
              <Link asChild>
                <NextLink href="/upload">{t("emptyAction")}</NextLink>
              </Link>
            }
          />
        ) : (
          <ImageWall
            items={library.items}
            total={library.total}
            page={library.page}
            pageCount={library.pageCount}
            selectedId={selected?.image.id}
            paidPrice={paidPrice}
            query={query}
            chips={chips}
            showCaptions={showCaptions}
            details={
              selected ? (
                <DetailsPanel
                  key={selected.image.id}
                  image={selected.image}
                  fields={selected.fields}
                  latestRun={selected.latestRun}
                  activeClients={selected.activeClients}
                  activeLicences={selected.activeLicences}
                  paidPrice={selected.paidPrice}
                  // The page param only when the Library has one, so a plain selection opens a plain address.
                  openHref={imagePageHref(selected.image.id, query, params.page !== undefined ? library.page : undefined)}
                  closeHref={libraryHref(query, { page: params.page !== undefined ? library.page : undefined })}
                />
              ) : undefined
            }
          />
        )}
      </PageMain>
    </>
  );
}

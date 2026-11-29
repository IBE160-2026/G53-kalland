import { Heading, Link } from "@digdir/designsystemet-react";
import NextLink from "next/link";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { ContextSidebar } from "@/app/_components/shell/sidebar";
import { EmptyState, PageMain } from "@/app/_components/shell/shell";
import { getDb } from "@/db/client";
import { listActiveClients } from "@/modules/accounts";
import { requireStaff } from "@/modules/auth";
import { latestSuccessfulRun } from "@/modules/ai";
import { getDraftFields, getLibraryImage, listLibrary } from "@/modules/images";
import { currentLicenceType, formatPrice } from "@/modules/licences";
import { DetailsPanel } from "./details-panel";
import { ImageWall } from "./image-wall";

const pageParam = z.coerce.number().int().min(1).catch(1);

// Staff landing page: the Library wall, newest first, and the Details panel of the image selected in the
// URL (`?image=<id>&page=<n>`), so the panel is server-rendered and survives a reload: the image, its
// editable fields and how its metadata was made (Story 3.4). A page past the end shows the last page.
export default async function LibraryPage({ searchParams }: PageProps<"/library">) {
  const actor = await requireStaff();
  const t = await getTranslations("library");
  const params = await searchParams;
  const imageId = z.uuid().safeParse(params.image);
  const library = await listLibrary(actor, pageParam.parse(params.page));
  const [image, fields, latestRun] = imageId.success
    ? await Promise.all([getLibraryImage(actor, imageId.data), getDraftFields(actor, imageId.data), latestSuccessfulRun(actor, imageId.data)])
    : [null, null, null];
  // The panel needs both reads; an image deleted between them is not selected.
  const selected = image && fields ? { image, fields, latestRun } : null;
  const licenceType = await currentLicenceType(getDb());
  const paidPrice = licenceType ? formatPrice(licenceType.priceMinor, licenceType.currency) : null;
  const activeClients = selected ? await listActiveClients() : [];

  return (
    <>
      <ContextSidebar label={t("filters")} toggleLabel={t("filtersToggle")}>
        <h2 className="sidebar-heading">{t("filters")}</h2>
        {library.total === 0 && <p className="muted">{t("filtersEmpty")}</p>}
      </ContextSidebar>
      <PageMain>
        <Heading level={1} className="visually-hidden">
          {t("title")}
        </Heading>
        {library.total === 0 ? (
          <EmptyState
            text={t("empty")}
            action={
              <Link asChild>
                <NextLink href="/upload">{t("emptyAction")}</NextLink>
              </Link>
            }
          />
        ) : (
          <div className="library" data-panel={selected ? "open" : undefined}>
            <ImageWall
              items={library.items}
              total={library.total}
              page={library.page}
              pageCount={library.pageCount}
              selectedId={selected?.image.id}
              paidPrice={paidPrice}
            />
            {selected && (
              <DetailsPanel
                key={selected.image.id}
                image={selected.image}
                fields={selected.fields}
                latestRun={selected.latestRun}
                activeClients={activeClients}
                paidPrice={paidPrice}
              />
            )}
          </div>
        )}
      </PageMain>
    </>
  );
}

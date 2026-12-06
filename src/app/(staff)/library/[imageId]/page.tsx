import type { Metadata } from "next";
import { Link } from "@digdir/designsystemet-react";
import NextLink from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { PageMain } from "@/app/_components/shell/shell";
import { requireStaff } from "@/modules/auth";
import { getLibraryImage, parseLibraryQuery } from "@/modules/images";
import { DetailsPanel } from "../details-panel";
import { libraryHref, libraryPageParam } from "../library-href";
import { loadImageDetails } from "../load-image";

// The tab title is the image's display title ("Untitled image" for a blank one).
export async function generateMetadata({ params }: PageProps<"/library/[imageId]">): Promise<Metadata> {
  const actor = await requireStaff();
  const id = z.uuid().safeParse((await params).imageId);
  const image = id.success ? await getLibraryImage(actor, id.data) : null;
  return image ? { title: image.title } : {};
}

// An image's full page for staff (FR-17, FR-30 staff part, UX-DR-18, UX-DR-25, Story 4.3): the Library
// Details panel in its page variant, with the larger preview and an address to share. A malformed or
// unknown id is Not found; a contact gets 403 from the guard. There is no context sidebar here.
// "Back to Library" returns to the search, filters and page the image was opened from (its params) with
// the image selected; a plain address (shared, or opened with none of them) backs to plain /library.
export default async function ImagePage({ params, searchParams }: PageProps<"/library/[imageId]">) {
  const actor = await requireStaff();
  const id = z.uuid().safeParse((await params).imageId);
  if (!id.success) notFound();
  const details = await loadImageDetails(actor, id.data);
  if (!details) notFound();
  const t = await getTranslations("library.imagePage");
  const search = await searchParams;
  const query = parseLibraryQuery(search);
  const page = search.page !== undefined ? libraryPageParam.parse(search.page) : undefined;
  const backHref = libraryHref(query, { page }) === "/library" ? "/library" : libraryHref(query, { page, image: id.data });

  return (
    <PageMain>
      <div className="image-page">
        <Link asChild>
          <NextLink href={backHref}>{t("back")}</NextLink>
        </Link>
        <DetailsPanel
          key={details.image.id}
          variant="page"
          image={details.image}
          fields={details.fields}
          latestRun={details.latestRun}
          activeClients={details.activeClients}
          activeLicences={details.activeLicences}
          paidPrice={details.paidPrice}
          closeHref={libraryHref(query, { page })}
        />
      </div>
    </PageMain>
  );
}

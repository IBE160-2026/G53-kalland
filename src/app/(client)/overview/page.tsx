import type { ReactNode } from "react";
import { Button, Heading, Link } from "@digdir/designsystemet-react";
import NextLink from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { PageMain } from "@/app/_components/shell/shell";
import { getClientImage, listClientImages, listNewClientImages, NO_CLIENT_FILTERS, visibleImageIds, type ClientImage } from "@/modules/access";
import { getClient, getShowCaptions, getUser } from "@/modules/accounts";
import { getPreviousLoginAt, requireContact } from "@/modules/auth";
import { formatPrice, listCart, listClientLicences } from "@/modules/licences";
import { formatOsloDateTime, formatOsloShortDate } from "@/modules/shared/time";
import { clientTile, panelLicence } from "../client-panel";
import { ClientDetailsPanel } from "../find-images/client-details-panel";
import { ClientWallTile } from "../find-images/client-wall";
import { overviewSince } from "./overview-since";
import { OverviewPanel } from "./overview-panel";
import { ToggleLink } from "./toggle-link";

const NEW_LIMIT = 24;
const OWN_LIMIT = 12;
const LICENCE_LIMIT = 5;

// Selecting an image puts it in the URL; selecting it again clears it.
const toggleHref = (imageId: string, selectedId: string | undefined) => (imageId === selectedId ? "/overview" : `/overview?image=${imageId}`);

// A section head (UX-DR-38): the heading, its count line or one-line empty state, and its link.
function SectionHead({ id, title, line, link }: { id: string; title: string; line: string; link?: ReactNode }) {
  return (
    <div className="overview-head">
      <h2 id={id}>{title}</h2>
      <p>{line}</p>
      {link}
    </div>
  );
}

// The client landing page (FR-38a, UX-DR-38): a welcome with the last login, then New for the client (images
// made visible since the previous login or in the last 30 days, whichever is longer), the newest own images
// and the newest licences. A licence the agency revoked stays in Licences, marked "Removed by the agency", as on
// the Licences tab (FR-25, S12). Selecting an image (`?image=<id>`) opens the client Details panel in place: beside
// the sections above 1240 px, below them at ≤ 1240 px. Every image read goes through access (AD-6); an image
// the client may not see, or a bad id, gives the Not found page (404). No Context sidebar here.
export default async function OverviewPage({ searchParams }: PageProps<"/overview">) {
  const actor = await requireContact();
  const params = await searchParams;
  const t = await getTranslations();

  let selected: ClientImage | null = null;
  if (params.image !== undefined) {
    const imageId = z.string().safeParse(params.image);
    selected = imageId.success ? await getClientImage(actor, imageId.data) : null;
    if (!selected) notFound();
  }

  const now = new Date();
  const [user, client, previousLogin, showCaptions, cart, own, licences] = await Promise.all([
    getUser(actor.userId),
    getClient(actor.clientId),
    getPreviousLoginAt(actor.userId),
    getShowCaptions(actor.userId),
    listCart(actor),
    listClientImages(actor, { page: 1, filters: { ...NO_CLIENT_FILTERS, own: true } }),
    listClientLicences(actor),
  ]);
  const { since, sinceLogin } = overviewSince(previousLogin, now);
  const recentLicences = licences.slice(0, LICENCE_LIMIT);
  const [fresh, visible, licence] = await Promise.all([
    listNewClientImages(actor, since, NEW_LIMIT),
    visibleImageIds(actor, recentLicences.map((row) => row.imageId)),
    selected ? panelLicence(t, actor, selected, cart) : null,
  ]);

  const firstName = user.name.split(/\s+/)[0];
  const inCart = new Set(cart.map((line) => line.imageId));
  const free = t("findImages.free");
  const captions = showCaptions ? undefined : "off";
  const tiles = (items: ClientImage[], label: string) => (
    <div className="wall" data-captions={captions}>
      <ul className="wall-tiles" aria-label={label}>
        {items.map((image) => (
          <ClientWallTile
            key={image.id}
            tile={clientTile(image, inCart, free)}
            href={toggleHref(image.id, selected?.id)}
            selected={image.id === selected?.id}
          />
        ))}
      </ul>
    </div>
  );

  return (
    <PageMain>
      <div className="overview" data-panel={selected ? "open" : undefined}>
        <div className="overview-sections">
          <div className="overview-welcome">
            <div>
              <Heading level={1} className="page-title">
                {t(previousLogin ? "overview.welcomeBack" : "overview.welcome", { name: firstName })}
              </Heading>
              <p className="overview-sub">
                {previousLogin
                  ? t("overview.subLine", { client: client.name, date: formatOsloShortDate(previousLogin) })
                  : t("overview.subLineFirst", { client: client.name })}
              </p>
            </div>
            <div className="overview-actions">
              <Button asChild variant="secondary">
                <NextLink href="/my-images">{t("overview.myImages")}</NextLink>
              </Button>
              <Button asChild variant="primary">
                <NextLink href="/find-images">{t("overview.findImages")}</NextLink>
              </Button>
            </div>
          </div>

          <section className="overview-section" aria-labelledby="overview-new">
            <SectionHead
              id="overview-new"
              title={t("overview.newTitle", { client: client.name })}
              line={
                fresh.total === 0
                  ? t(sinceLogin ? "overview.newEmptySinceLogin" : "overview.newEmptyLast30")
                  : t(sinceLogin ? "overview.newSinceLogin" : "overview.newLast30", { n: fresh.total })
              }
            />
            {fresh.total > 0 && tiles(fresh.items, t("overview.newLabel"))}
          </section>

          <section className="overview-section" aria-labelledby="overview-own">
            <SectionHead
              id="overview-own"
              title={t("overview.ownTitle")}
              line={own.total === 0 ? t("overview.ownEmpty") : t("overview.ownCount", { n: own.total, client: client.name })}
              link={
                <Link asChild>
                  <NextLink href="/my-images">{t("overview.ownLink")}</NextLink>
                </Link>
              }
            />
            {own.total > 0 && tiles(own.items.slice(0, OWN_LIMIT), t("overview.ownLabel"))}
          </section>

          <section className="overview-section" aria-labelledby="overview-licences">
            <SectionHead
              id="overview-licences"
              title={t("overview.licencesTitle")}
              line={licences.length === 0 ? t("overview.licencesEmpty") : t("overview.licencesCount", { n: licences.length, client: client.name })}
              link={
                <Link asChild>
                  <NextLink href="/licence-history">{t("overview.licencesLink")}</NextLink>
                </Link>
              }
            />
            {recentLicences.length > 0 && (
              <ul className="overview-licences">
                {recentLicences.map((row) => (
                  <li key={row.id}>
                    <span className="overview-licence-main">
                      <span className="overview-licence-title">
                        {visible.has(row.imageId) ? (
                          <ToggleLink href={toggleHref(row.imageId, selected?.id)} pressed={row.imageId === selected?.id}>
                            {row.imageTitle}
                          </ToggleLink>
                        ) : (
                          row.imageTitle
                        )}
                      </span>
                      {row.revoked && <span className="licence-removed">{t("licenceHistory.removed")}</span>}
                      <span className="overview-licence-meta">
                        {t("overview.licenceLine", { date: formatOsloDateTime(row.createdAt), who: row.contactName ?? t("overview.byAgency") })}
                      </span>
                    </span>
                    <span className="price">{row.priceMinor === 0 ? free : formatPrice(row.priceMinor, row.currency)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        {selected && licence && (
          <OverviewPanel imageId={selected.id}>
            <ClientDetailsPanel key={selected.id} image={selected} licence={licence} />
          </OverviewPanel>
        )}
      </div>
    </PageMain>
  );
}

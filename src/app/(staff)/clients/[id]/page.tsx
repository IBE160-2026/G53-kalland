import { Button, Heading, Link, Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow, Tag } from "@digdir/designsystemet-react";
import Image from "next/image";
import NextLink from "next/link";
import { getTranslations } from "next-intl/server";
import { EmptyState, PageMain } from "@/app/_components/shell/shell";
import { StatusTag } from "@/app/_components/status-tag";
import { listVisibleImagesForStaff } from "@/modules/access";
import { listContactsForStaff } from "@/modules/accounts";
import { requireStaff } from "@/modules/auth";
import { formatPrice, listClientLicencesForStaff } from "@/modules/licences";
import { formatOsloDateTime } from "@/modules/shared/time";
import { LicenceStatus } from "../../licences/licence-status";
import { newSetupLinkAction, setContactStatusAction } from "../contact-actions";
import { ContactStatusForm } from "../contact-status-form";
import { loadClient } from "../load-client";
import { ContactRow } from "../contact-row";
import { StatusForm } from "../status-form";

// Shows an org number in the usual groups of three: 921 456 786.
function formatOrgNumber(value: string): string {
  return value.replace(/^(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3");
}

// A client's card for staff (FR-1, FR-2, FR-4, FR-5, FR-7): details, contacts, the images visible to the client
// and its licences. Edit, Set inactive or Set active, Deactivate or Reactivate, New setup link, never delete
// (S10). Staff notes and the account manager appear only here. Visible images come from access's one rule, so
// the count equals the client's Find images total; at most the newest 48 are shown (Story 2.5).
export default async function ClientPage({ params }: PageProps<"/clients/[id]">) {
  const actor = await requireStaff();
  const client = await loadClient(actor, (await params).id);
  const t = await getTranslations("clients");
  const tContacts = await getTranslations("contacts");
  const tLicences = await getTranslations("licences");
  const [contacts, visible, licences] = await Promise.all([
    listContactsForStaff(actor, client.id),
    listVisibleImagesForStaff(actor, client.id),
    listClientLicencesForStaff(actor, client.id),
  ]);
  const addHref = `/clients/${client.id}/contacts/new`;

  return (
    <PageMain>
      <div className="client-head">
        <div className="client-title">
          <Heading level={1} className="page-title">
            {client.name}
          </Heading>
          <StatusTag state={client.status}>{t(`status.${client.status}`)}</StatusTag>
        </div>
        <div className="client-actions">
          <Button asChild variant="secondary" data-size="sm">
            <NextLink href={`/clients/${client.id}/edit`}>{t("edit")}</NextLink>
          </Button>
          <StatusForm key={client.status} clientId={client.id} status={client.status} />
        </div>
      </div>

      <section className="client-section" aria-labelledby="client-details">
        <h2 id="client-details" className="section-title">
          {t("details")}
        </h2>
        <dl className="key-values">
          <dt>{t("orgNumber")}</dt>
          <dd>{client.orgNumber ? formatOrgNumber(client.orgNumber) : t("none")}</dd>
          <dt>{t("billingEmail")}</dt>
          <dd>{client.billingEmail ?? t("none")}</dd>
          <dt>{t("accountManager")}</dt>
          <dd>{client.accountManagerName ?? t("none")}</dd>
          <dt>{t("statusLabel")}</dt>
          <dd>{t(`statusText.${client.status}`)}</dd>
        </dl>
        <div className="client-notes">
          <h3 className="section-title">{t("staffNotes")}</h3>
          <p className="muted">{t("staffOnly")}</p>
          <p className="client-notes-body">{client.staffNotes || t("none")}</p>
        </div>
      </section>

      <section className="client-section" aria-labelledby="client-contacts">
        <div className="section-head">
          <h2 id="client-contacts" className="section-title">
            {tContacts("title")}
          </h2>
          {contacts.length > 0 && (
            <Button asChild variant="secondary" data-size="sm">
              <NextLink href={addHref}>{tContacts("add")}</NextLink>
            </Button>
          )}
        </div>
        {contacts.length === 0 ? (
          <EmptyState
            text={tContacts("empty")}
            action={
              <Link asChild>
                <NextLink href={addHref}>{tContacts("add")}</NextLink>
              </Link>
            }
          />
        ) : (
          <ul className="contact-list">
            {contacts.map((contact) => (
              <ContactRow
                key={contact.id}
                personId={contact.id}
                idName="contactId"
                name={contact.name}
                setupLinkAction={newSetupLinkAction}
                namespace="contacts"
                who={
                  <span className="contact-who">
                    <span className="contact-name">{contact.name}</span>
                    <span className="contact-details">
                      {contact.phone ? `${contact.email}, ${contact.phone}` : contact.email}
                    </span>
                  </span>
                }
                actions={
                  <>
                    <StatusTag state={contact.status}>{tContacts(`status.${contact.status}`)}</StatusTag>
                    <Button asChild variant="tertiary" data-size="sm">
                      <NextLink
                        href={`/clients/${client.id}/contacts/${contact.id}/edit`}
                        aria-label={tContacts("editLabel", { name: contact.name })}
                      >
                        {tContacts("edit")}
                      </NextLink>
                    </Button>
                    <ContactStatusForm
                      key={contact.status}
                      personId={contact.id}
                      idName="contactId"
                      name={contact.name}
                      status={contact.status}
                      action={setContactStatusAction}
                      namespace="contacts"
                    />
                  </>
                }
              />
            ))}
          </ul>
        )}
      </section>

      <section className="client-section" aria-labelledby="client-images">
        <div className="section-head">
          <h2 id="client-images" className="section-title">
            {t("images.title")}
          </h2>
          {visible.total > 0 && <span className="client-images-count">{t("images.count", { n: visible.total })}</span>}
        </div>
        {visible.total === 0 ? (
          <EmptyState text={t("images.empty")} />
        ) : (
          <>
            <ul className="client-images" aria-label={t("images.list")}>
              {visible.items.map((image) => (
                <li key={image.id}>
                  <NextLink href={`/library/${image.id}`} className="client-image-link">
                    <span className="client-image-thumb">
                      {image.width !== null && (
                        <Image src={`/api/images/${image.id}/thumbnail`} alt={image.alt} width={96} height={96} unoptimized />
                      )}
                    </span>
                    <span className="client-image-title">{image.title}</span>
                    {image.own && (
                      <Tag data-color="success" data-size="sm">
                        {t("images.own")}
                      </Tag>
                    )}
                  </NextLink>
                </li>
              ))}
            </ul>
            {visible.items.length < visible.total && (
              <p className="muted">{t("images.truncated", { shown: visible.items.length, total: visible.total })}</p>
            )}
          </>
        )}
      </section>

      <section className="client-section" aria-labelledby="client-licences">
        <h2 id="client-licences" className="section-title">
          {t("licences.title")}
        </h2>
        {licences.length === 0 ? (
          <EmptyState text={t("licences.empty")} />
        ) : (
          <div className="licence-table-scroll">
            <Table className="licence-table" zebra>
              <caption className="visually-hidden">{t("licences.caption")}</caption>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>{tLicences("image")}</TableHeaderCell>
                  <TableHeaderCell>{tLicences("contact")}</TableHeaderCell>
                  <TableHeaderCell>{tLicences("licenceType")}</TableHeaderCell>
                  <TableHeaderCell>{tLicences("price")}</TableHeaderCell>
                  <TableHeaderCell>{tLicences("source")}</TableHeaderCell>
                  <TableHeaderCell>{tLicences("date")}</TableHeaderCell>
                  <TableHeaderCell>{tLicences("status")}</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {licences.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>{row.imageTitle}</TableCell>
                    <TableCell>{row.contactName ?? tLicences("noContact")}</TableCell>
                    <TableCell>{row.licenceTypeName}</TableCell>
                    <TableCell>{row.priceMinor === 0 ? tLicences("free") : formatPrice(row.priceMinor, row.currency)}</TableCell>
                    <TableCell>{tLicences(`sources.${row.source}`)}</TableCell>
                    <TableCell>{formatOsloDateTime(row.createdAt)}</TableCell>
                    <TableCell>
                      <LicenceStatus row={row} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </PageMain>
  );
}

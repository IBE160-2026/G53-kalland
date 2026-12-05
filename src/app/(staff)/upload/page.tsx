import { Heading } from "@digdir/designsystemet-react";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { PageMain } from "@/app/_components/shell/shell";
import { getDb } from "@/db/client";
import { listActiveClients } from "@/modules/accounts";
import { requireStaff } from "@/modules/auth";
import { getDraftFields, getLibraryImage, listBatches, listBatchUploads, type BatchListItem } from "@/modules/images";
import { currentLicenceType, formatPrice } from "@/modules/licences";
import { BatchSettingsSummary } from "./batch-settings-summary";
import { BatchSidebar, type BatchLink } from "./batch-sidebar";
import { batchNameParts, batchWhen, countStates, whatIsLeft } from "./batch-progress";
import { UploadViewProvider } from "./upload-view";
import { UploadWorkspace } from "./upload-workspace";

// Upload (FR-8, Story 3.1). `?batch=<id>` opens any staff user's batch with its stored rows; any other
// value gives a fresh page ("New batch"). `?image=<id>` selects a stored file of that batch for the
// Details panel, where staff check and correct a draft (Story 3.3); `?duplicate=<row key>` selects a duplicate row of this browser instead (Story 3.2). Only
// the batch owner adds files to it and edits its settings (Story 3.7): "New batch" shows the settings form
// above the drop zone, an open batch a summary of its settings under its title.
export default async function UploadPage({ searchParams }: PageProps<"/upload">) {
  const actor = await requireStaff();
  const t = await getTranslations("upload");
  const params = await searchParams;
  const batchId = z.uuid().safeParse(params.batch);
  const imageId = z.uuid().safeParse(params.image);
  const batch = batchId.success ? await listBatchUploads(actor, batchId.data) : null;
  const batches = await listBatches(actor);
  const stored = batch?.rows.find((row) => imageId.success && row.id === imageId.data && row.processingState !== "uploading");
  // The panel's image, and the editor's fields, camera data and keyword rows (Story 3.3).
  const [selected, draft] = stored ? await Promise.all([getLibraryImage(actor, stored.id), getDraftFields(actor, stored.id)]) : [null, null];
  const duplicateKey = typeof params.duplicate === "string" ? params.duplicate : null;
  const own = batch ? batch.ownerId === actor.userId : true;
  // The price Paid shows: in the settings form, the panel and a duplicate's card.
  const licenceType = await currentLicenceType(getDb());
  const paidPrice = licenceType ? formatPrice(licenceType.priceMinor, licenceType.currency) : null;
  // Only the owner edits settings, so only they need the clients to choose from.
  const activeClients = own ? await listActiveClients() : [];

  // A batch has no stored name (decided 2026-11-29, kept by Story 3.7): "Batch from 29 Nov, 10:31", prefixed
  // with the owner's name for other staff's batches.
  const nameOf = (item: { ownerId: string; ownerName: string; createdAt: Date }) => {
    const parts = batchNameParts(item.createdAt);
    return item.ownerId === actor.userId ? t("batchName", parts) : t("otherBatchName", { ...parts, owner: item.ownerName });
  };
  const now = new Date();
  const linkOf = (item: BatchListItem): BatchLink => {
    const when = batchWhen(item.createdAt, now);
    const left = whatIsLeft(countStates(item.states));
    return {
      id: item.id,
      name: nameOf(item),
      sub: t("batches.sub", {
        when: when.key === "date" ? when.date : t(`batches.when.${when.key}`),
        left: left.key === "needYou" || left.key === "readyToPublish" ? t(`batches.left.${left.key}`, { n: left.n }) : t(`batches.left.${left.key}`),
      }),
      fileCount: item.fileCount,
    };
  };

  const open = batch ? { id: batch.batchId, own, rows: batch.rows } : null;

  // The sidebar's to-do list and the file list share the chosen to-do item (Story 3.6).
  return (
    <UploadViewProvider key={batch?.batchId ?? "new"} batch={open}>
      <BatchSidebar batch={open} own={batches.own.map(linkOf)} other={batches.other.map(linkOf)} />
      <PageMain>
        <header className="batch-head">
          <Heading level={1} className="page-title">
            {batch ? nameOf(batch) : t("newBatch")}
          </Heading>
          {batch && (
            <p className="muted">
              {own ? t("startedBy", { owner: batch.ownerName }) : t("notOwner", { owner: batch.ownerName })}
            </p>
          )}
          {batch && (
            <BatchSettingsSummary
              batchId={batch.batchId}
              version={batch.settings.version}
              settings={{ ...batch.settings.settings, clients: batch.settings.clients }}
              draftCount={batch.settings.draftCount}
              canEdit={own}
              activeClients={activeClients}
              paidPrice={paidPrice}
            />
          )}
        </header>
        <UploadWorkspace
          key={batch?.batchId ?? "new"}
          batch={open}
          canAdd={own}
          selected={selected}
          draft={draft}
          duplicateKey={duplicateKey}
          paidPrice={paidPrice}
          activeClients={activeClients}
        />
      </PageMain>
    </UploadViewProvider>
  );
}

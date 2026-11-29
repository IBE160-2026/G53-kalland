import type { BatchStateCount, ExistingImage, UploadRow } from "@/modules/images";

// What the Upload page shows for each file and batch (Story 3.1). Pure, so the to-do list, the progress
// legend and the batch list all count with the same function and always match (UX-DR-30, UX-DR-31).

// A row's status tag. "rejected" is never stored: it exists only in the browser that sent the file.
export type RowKind =
  | "uploading"
  | "queued"
  | "generating"
  | "failed"
  | "needsAltText"
  | "ready"
  | "published"
  | "archived"
  | "rejected";

// A file sent from this browser (the upload queue). `percent` and "not added" are browser-local (AD-11).
export type LocalRow = {
  key: string;
  imageId: string | null;
  filename: string;
  // `processing`: every byte is sent and the server is generating the metadata inline (AD-12).
  phase: "waiting" | "sending" | "processing" | "done" | "rejected";
  percent: number;
  // The upload answer, shown until the server rows catch up after router.refresh().
  result?: { processingState: "ready" | "failed"; title: string | null; thumbnailUrl: string; failureReason: UploadRow["failureReason"] };
  // A key in messages/en.json; rejection messages take the file name as {name}.
  messageKey?: string;
  // A duplicate's stored twin, from the upload answer (Story 3.2); null when it could not be found.
  existing?: ExistingImage | null;
};

export type BatchRow = {
  key: string;
  // Set once the file is stored, so the row can be selected.
  imageId: string | null;
  filename: string;
  title: string | null;
  kind: RowKind;
  // Only for files this browser is sending.
  percent: number | null;
  thumbnailUrl: string | null;
  messageKey: string | null;
  failureReason: UploadRow["failureReason"];
  // Only on a duplicate row: the stored image it matches.
  existing: ExistingImage | null;
};

// The tag of a stored image. Ready without alt text needs the user; failed stays failed (UX-DR-14).
export function kindOf(row: Pick<UploadRow, "status" | "processingState" | "hasAltText">): RowKind {
  if (row.status === "published") return "published";
  if (row.status === "archived") return "archived";
  if (row.processingState === "ready") return row.hasAltText ? "ready" : "needsAltText";
  return row.processingState;
}

// Rows = server rows (the truth after router.refresh()) overlaid by this browser's rows for the files it
// sent, keyed by image id. A server row past `uploading` wins; until then the local row shows its % or
// its answer. A stored row still `uploading` that this browser is not sending has lost its file when it is
// the user's own batch (after a reload, nothing will send it any more); in another user's batch it is
// being sent from their browser. Local rows the server does not list (not added, or not refreshed yet)
// follow in the order they were added.
export function mergeRows(serverRows: UploadRow[], localRows: LocalRow[], ownBatch: boolean): BatchRow[] {
  const localById = new Map(localRows.filter((row) => row.imageId).map((row) => [row.imageId, row]));
  const merged = serverRows.map((server): BatchRow => {
    const local = localById.get(server.id);
    if (server.processingState !== "uploading" || !local) {
      const lost = server.processingState === "uploading" && ownBatch;
      return {
        key: server.id,
        imageId: server.processingState === "uploading" ? null : server.id,
        filename: server.filename,
        title: server.title,
        kind: lost ? "rejected" : kindOf(server),
        percent: null,
        thumbnailUrl: server.thumbnailUrl,
        messageKey: lost ? "upload.rejected.connectionLost" : null,
        failureReason: lost ? null : server.failureReason,
        existing: null,
      };
    }
    return fromLocal(local);
  });
  const listed = new Set(serverRows.map((row) => row.id));
  const unlisted = localRows.filter((row) => !row.imageId || !listed.has(row.imageId)).map(fromLocal);
  return [...merged, ...unlisted];
}

function fromLocal(row: LocalRow): BatchRow {
  const base = {
    key: row.key,
    filename: row.filename,
    percent: null,
    messageKey: row.messageKey ?? null,
    failureReason: null,
    existing: null,
  };
  if (row.phase === "done" && row.result) {
    const { processingState, title, thumbnailUrl, failureReason } = row.result;
    return { ...base, imageId: row.imageId, title, kind: processingState, thumbnailUrl, failureReason };
  }
  if (row.phase === "rejected") {
    return { ...base, imageId: null, title: null, kind: "rejected", thumbnailUrl: null, existing: row.existing ?? null };
  }
  if (row.phase === "processing") return { ...base, imageId: null, title: null, kind: "generating", thumbnailUrl: null };
  return { ...base, imageId: null, title: null, kind: "uploading", percent: row.percent, thumbnailUrl: null };
}

// The row's message line (Story 3.2): a rejection message (it takes the file name as {name}); for a failed
// image, "Metadata could not be generated: {reason}. …" with its plain reason (`reasonKey`); otherwise the
// missing alt text, or nothing.
export type RowMessage = { key: string; reasonKey?: string };

export function failureReasonKey(reason: NonNullable<UploadRow["failureReason"]>): string {
  return `upload.failure.reason.${reason}`;
}

export function rowMessage(row: Pick<BatchRow, "kind" | "messageKey" | "failureReason">): RowMessage | null {
  if (row.messageKey) return { key: row.messageKey };
  if (row.kind === "failed" && row.failureReason) return { key: "upload.failure.message", reasonKey: failureReasonKey(row.failureReason) };
  if (row.kind === "needsAltText") return { key: "upload.meta.altTextMissing" };
  return null;
}

// What selecting a row puts in the URL: a stored image (`?image=<id>`), or a duplicate whose stored twin
// was found (`?duplicate=<row key>`, a key that exists only in this browser). Other rows are not selectable.
export function selectionOf(row: Pick<BatchRow, "key" | "imageId" | "kind" | "existing">): { image: string } | { duplicate: string } | null {
  if (row.imageId) return { image: row.imageId };
  if (row.kind === "rejected" && row.existing) return { duplicate: row.key };
  return null;
}

// "Remove from this list": drops a browser-local row, so it leaves the list and the counts.
export function removeRow<T extends { key: string }>(rows: T[], key: string): T[] {
  return rows.filter((row) => row.key !== key);
}

// The panel's "Publish this image" (FR-19a): hidden once the image is no longer a draft; disabled with the
// "not ready" reason while it is still uploading, queued or generating; otherwise enabled.
export type PublishAction = "hidden" | "notReady" | "enabled";

export function publishAction(image: Pick<UploadRow, "status" | "processingState">): PublishAction {
  if (image.status !== "draft") return "hidden";
  return image.processingState === "ready" || image.processingState === "failed" ? "enabled" : "notReady";
}

export type BatchCounts = {
  failed: number;
  needAltText: number;
  readyToPublish: number;
  stillProcessing: number;
  notAdded: number;
  published: number;
  total: number;
};

// The to-do items and the legend, in their display order.
export const COUNT_ORDER = ["failed", "needAltText", "readyToPublish", "stillProcessing", "notAdded", "published"] as const;
export type CountKey = (typeof COUNT_ORDER)[number];

export const COUNTED_AS: Record<RowKind, CountKey> = {
  failed: "failed",
  needsAltText: "needAltText",
  ready: "readyToPublish",
  uploading: "stillProcessing",
  queued: "stillProcessing",
  generating: "stillProcessing",
  rejected: "notAdded",
  published: "published",
  // An archived image was published and needs nothing more from the batch.
  archived: "published",
};

// Rows (each counting `count` times, 1 by default) → counts per to-do item.
export function countRows(rows: { kind: RowKind; count?: number }[]): BatchCounts {
  const counts: BatchCounts = { failed: 0, needAltText: 0, readyToPublish: 0, stillProcessing: 0, notAdded: 0, published: 0, total: 0 };
  for (const { kind, count = 1 } of rows) {
    counts[COUNTED_AS[kind]] += count;
    counts.total += count;
  }
  return counts;
}

// The stored state counts of a batch (images.listBatches) → counts.
export function countStates(states: BatchStateCount[]): BatchCounts {
  return countRows(states.map((state) => ({ kind: kindOf(state), count: state.count })));
}

// The batch list's "what is left": still processing first, then what needs the user, then what is ready.
export type WhatIsLeft = { key: "processing" } | { key: "needYou" | "readyToPublish"; n: number } | { key: "allPublished" };

export function whatIsLeft(counts: BatchCounts): WhatIsLeft {
  if (counts.stillProcessing > 0) return { key: "processing" };
  const needYou = counts.failed + counts.needAltText;
  if (needYou > 0) return { key: "needYou", n: needYou };
  if (counts.readyToPublish > 0) return { key: "readyToPublish", n: counts.readyToPublish };
  return { key: "allPublished" };
}

// System timestamps are shown in Europe/Oslo (Conventions: Time).
const TIME_ZONE = "Europe/Oslo";
const dayMonth = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, day: "numeric", month: "short" });
const hourMinute = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

// "29 Nov" and "10:31" in Oslo time: the parts of a batch's derived name, "Batch from 29 Nov, 10:31".
export function batchNameParts(createdAt: Date): { date: string; time: string } {
  return { date: dayMonth.format(createdAt), time: hourMinute.format(createdAt) };
}

// When a batch was started, for the batch list: today, yesterday, or "16 Nov" (Oslo days).
export function batchWhen(createdAt: Date, now: Date): { key: "today" | "yesterday" } | { key: "date"; date: string } {
  const day = isoDay.format(createdAt);
  if (day === isoDay.format(now)) return { key: "today" };
  // Noon UTC minus a day lands on the previous Oslo day whatever the DST offset.
  const yesterday = new Date(`${isoDay.format(now)}T12:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  if (day === isoDay.format(yesterday)) return { key: "yesterday" };
  return { key: "date", date: dayMonth.format(createdAt) };
}

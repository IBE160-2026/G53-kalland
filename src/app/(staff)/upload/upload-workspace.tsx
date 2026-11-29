"use client";

import { useEffect, useEffectEvent, useState, type ChangeEvent } from "react";
import { useTranslations } from "next-intl";
import { Button, EXPERIMENTAL_FileUpload as FileUpload } from "@digdir/designsystemet-react";
import type { LibraryImage } from "@/modules/images";
import { COUNT_ORDER, countRows, kindOf, selectionOf } from "./batch-progress";
import { DuplicateAlert } from "./duplicate-alert";
import { FileRow } from "./file-row";
import { UploadDetails } from "./upload-details";
import { useBatchRows, useUploadQueue, type OpenBatch } from "./upload-queue";

const ACCEPT = "image/jpeg,image/png";

// The batch view on Upload (UX-DR-26 to UX-DR-33): drop zone or drop bar (the owner only), progress legend
// and meter, the file rows, and the Details panel of the selected file: a stored image (`?image=`), or a
// duplicate row of this browser (`?duplicate=<row key>`) with its context alert (Story 3.2). Rows are derived on every render
// from the server rows and the upload queue, so a refresh after an upload or a publish shows at once.
export function UploadWorkspace({
  batch,
  canAdd,
  selected,
  duplicateKey,
  paidPrice,
}: {
  batch: OpenBatch | null;
  canAdd: boolean;
  selected: LibraryImage | null;
  duplicateKey: string | null;
  paidPrice: string | null;
}) {
  const t = useTranslations("upload");
  const { addFiles, endFreshRun } = useUploadQueue();
  const { rows, local } = useBatchRows(batch);
  const [dragging, setDragging] = useState(false);
  const batchId = batch?.id ?? null;

  // Files added on a later fresh page start another batch.
  useEffect(() => {
    if (batchId) return;
    return endFreshRun;
  }, [batchId, endFreshRun]);

  function add(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (files.length > 0) addFiles(batchId, files);
  }

  function onChoose(event: ChangeEvent<HTMLInputElement>) {
    add(event.target.files);
    // Lets the same file be chosen again.
    event.target.value = "";
  }

  // Once the batch has files, the whole page accepts dropped files (UX-DR-27).
  const hasRows = rows.length > 0;
  const acceptsPageDrops = canAdd && hasRows;
  const onPageDrop = useEffectEvent((files: FileList | null) => add(files));
  useEffect(() => {
    if (!acceptsPageDrops) return;
    const isFileDrag = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;
    const over = (event: DragEvent) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      setDragging(true);
    };
    const leave = (event: DragEvent) => {
      if (event.relatedTarget === null) setDragging(false);
    };
    const drop = (event: DragEvent) => {
      if (!isFileDrag(event)) return;
      event.preventDefault();
      setDragging(false);
      onPageDrop(event.dataTransfer?.files ?? null);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [acceptsPageDrops]);

  const counts = countRows(rows);
  const legend = COUNT_ORDER.filter((key) => counts[key] > 0);
  const sending = local.some((entry) => entry.phase === "waiting" || entry.phase === "sending");
  // On the fresh page a stored row links to the batch its upload created.
  const rowBatch = (key: string) => batchId ?? local.find((entry) => entry.key === key)?.batchId ?? null;
  const selectedRow = selected ? rows.find((row) => row.imageId === selected.id) : undefined;
  const selectedKind = selected ? (selectedRow?.kind ?? kindOf({ ...selected, hasAltText: !selected.missingFields.includes("altText") })) : null;
  // A duplicate key means nothing after a reload or once the row is removed: then nothing is selected.
  const duplicateRow = !selected && duplicateKey ? rows.find((row) => row.key === duplicateKey && row.existing) : undefined;
  const isSelected = (row: (typeof rows)[number]) => (selected ? row.imageId === selected.id : row.key === duplicateRow?.key);

  return (
    <div className="upload" data-panel={selected || duplicateRow ? "open" : undefined}>
      <div className="upload-main">
        {canAdd &&
          (hasRows ? (
            <div className="drop-bar" data-dragging={dragging || undefined}>
              <Button asChild variant="secondary" data-size="sm">
                <label>
                  {t("addMore")}
                  <input type="file" className="visually-hidden" multiple accept={ACCEPT} onChange={onChoose} />
                </label>
              </Button>
              <span className="muted">{t("dropAnywhere")}</span>
            </div>
          ) : (
            // The native file input covers the whole zone (Designsystemet CSS), so a dropped file reaches
            // `onChange`. No drop handler here: one would add every dropped file a second time.
            <FileUpload className="drop-zone">
              <p id="drop-zone-text">{t("dropZone")}</p>
              <Button asChild variant="secondary">
                <span>{t("chooseFiles")}</span>
              </Button>
              <input
                type="file"
                multiple
                accept={ACCEPT}
                aria-label={t("chooseFiles")}
                aria-describedby="drop-zone-text"
                onChange={onChoose}
              />
            </FileUpload>
          ))}
        {sending && <p className="upload-keep-open">{t("keepOpen")}</p>}

        {hasRows && (
          <div className="batch-progress">
            <ul className="batch-legend" aria-label={t("progress")}>
              {legend.map((key) => (
                <li key={key} data-count={key}>
                  <span className="batch-dot" aria-hidden="true" />
                  <b>{counts[key]}</b> {t(`count.${key}`, { n: counts[key] })}
                </li>
              ))}
            </ul>
            {/* Decorative: the legend carries the meaning (UX-DR-31). */}
            <div className="batch-meter" aria-hidden="true">
              {legend.map((key) => (
                <i key={key} data-count={key} style={{ width: `${(counts[key] / counts.total) * 100}%` }} />
              ))}
            </div>
          </div>
        )}

        {/* Always present, so screen readers announce rows as they are added and change state. */}
        <ul className="file-list" aria-label={t("files")} aria-live="polite" hidden={!hasRows}>
          {rows.map((row) => {
            const base = rowBatch(row.key);
            const selection = selectionOf(row);
            const rowSelected = isSelected(row);
            let href: string | null = null;
            if (selection && base) {
              const param = "image" in selection ? `image=${selection.image}` : `duplicate=${selection.duplicate}`;
              href = rowSelected ? `/upload?batch=${base}` : `/upload?batch=${base}&${param}`;
            }
            return <FileRow key={row.key} row={row} href={href} selected={rowSelected} />;
          })}
        </ul>
      </div>

      {selected && selectedKind && (
        <UploadDetails
          key={selected.id}
          image={selected}
          kind={selectedKind}
          failureReason={selectedRow?.failureReason ?? null}
          paidPrice={paidPrice}
        />
      )}
      {duplicateRow?.existing && (
        <DuplicateAlert
          key={duplicateRow.key}
          rowKey={duplicateRow.key}
          filename={duplicateRow.filename}
          existing={duplicateRow.existing}
          closeHref={batchId ? `/upload?batch=${batchId}` : "/upload"}
          paidPrice={paidPrice}
        />
      )}
    </div>
  );
}

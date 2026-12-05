"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, EXPERIMENTAL_FileUpload as FileUpload } from "@digdir/designsystemet-react";
import { useInlineDetails } from "@/app/_components/use-inline-details";
import type { DraftFields, LibraryImage } from "@/modules/images";
import { BatchSettingsFields } from "./batch-settings-form";
import { DEFAULT_SETTINGS, toBatchSettings } from "./batch-settings-value";
import { COUNT_ORDER, COUNTED_AS, countRows, kindOf, selectionOf } from "./batch-progress";
import { DuplicateAlert } from "./duplicate-alert";
import { groupCounts, groupOpen, layoutRows, reconcile, sameLayout, sectionOf, withQueueKeys } from "./file-order";
import { FileRow } from "./file-row";
import { UploadDetails } from "./upload-details";
import { useBatchRows, useUploadQueue, type OpenBatch } from "./upload-queue";
import { useUploadView } from "./upload-view";

const ACCEPT = "image/jpeg,image/png";

// Focus in the file list or the Details panel means the user is working there (Story 3.6). Read from the
// document on every focus change and every render, so a panel that closes with focus inside counts too.
const WORK_AREA = ".file-list, .details-panel";

function subscribeFocus(onChange: () => void): () => void {
  document.addEventListener("focusin", onChange);
  document.addEventListener("focusout", onChange);
  return () => {
    document.removeEventListener("focusin", onChange);
    document.removeEventListener("focusout", onChange);
  };
}

function useFocusInWork(): boolean {
  return useSyncExternalStore(
    subscribeFocus,
    () => document.activeElement?.closest(WORK_AREA) != null,
    () => false,
  );
}

// The batch view on Upload (UX-DR-26 to UX-DR-33): drop zone or drop bar (the owner only), progress legend
// and meter, the file rows, and the Details panel of the selected file: a stored image (`?image=`), or a
// duplicate row of this browser (`?duplicate=<row key>`) with its context alert (Story 3.2). Rows are derived on every render
// from the server rows and the upload queue, so a refresh after an upload or a publish shows at once. The
// panel is beside the list, or at ≤ 1240 px inside it after the selected row; never both (Story 3.3).
// Files that need the user come first and ready and published files fold into one group row; the order
// holds while the user works in the list or the panel, and catches up when they are idle (Story 3.6).
// On the fresh page ("New batch") the batch settings form sits above the drop zone until the batch
// exists; its values go with the first files (Story 3.7).
export function UploadWorkspace({
  batch,
  canAdd,
  selected,
  draft,
  duplicateKey,
  paidPrice,
  activeClients,
}: {
  batch: OpenBatch | null;
  canAdd: boolean;
  selected: LibraryImage | null;
  draft: DraftFields | null;
  duplicateKey: string | null;
  paidPrice: string | null;
  activeClients: { id: string; name: string }[];
}) {
  const t = useTranslations("upload");
  const { addFiles, endFreshRun } = useUploadQueue();
  const { rows: merged, local } = useBatchRows(batch);
  const rows = useMemo(() => withQueueKeys(merged, local), [merged, local]);
  const { chosen, choice, order, back } = useUploadView();
  const router = useRouter();
  const focusInWork = useFocusInWork();
  const [dragging, setDragging] = useState(false);
  const narrow = useInlineDetails();
  const batchId = batch?.id ?? null;
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const showSettings = canAdd && !batchId && !local.some((entry) => entry.batchId);

  // Files added on a later fresh page start another batch.
  useEffect(() => {
    if (batchId) return;
    return endFreshRun;
  }, [batchId, endFreshRun]);

  function add(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (files.length > 0) addFiles(batchId, files, batchId ? undefined : toBatchSettings(settings));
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

  // The order (Story 3.6): fresh when the user is idle (nothing selected, focus outside the list and the
  // panel) or chooses a to-do item; otherwise the frozen order, so no row moves under the user.
  const fresh = useMemo(() => layoutRows(rows, chosen), [rows, chosen]);
  // An item that runs out of files clears `chosen` without a new `order`: the list then holds until idle.
  const [frozen, setFrozen] = useState({ chosen, order, layout: fresh });
  const relayout = (!selected && !duplicateRow && !focusInWork) || frozen.order !== order;
  const layout = relayout ? fresh : reconcile(frozen.layout, rows);
  const layoutChosen = relayout ? chosen : frozen.chosen;
  // Stored while busy too, so a new row keeps the place it was given.
  if (frozen.chosen !== layoutChosen || frozen.order !== order || !sameLayout(frozen.layout, layout)) {
    setFrozen({ chosen: layoutChosen, order, layout });
  }
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const readyFirst = layoutChosen === "readyToPublish";
  const ordered = (readyFirst ? [...layout.group, ...layout.top] : [...layout.top, ...layout.group]).map((key) => byKey.get(key)!);
  const inGroup = new Set(layout.group);

  // Each row's link, in display order: selecting it, or (on the selected row) deselecting it.
  const linked = ordered.map((row) => {
    const base = rowBatch(row.key);
    const selection = selectionOf(row);
    const selectHref =
      selection && base ? `/upload?batch=${base}&${"image" in selection ? `image=${selection.image}` : `duplicate=${selection.duplicate}`}` : null;
    const rowSelected = isSelected(row);
    // "Next image" goes only to stored images: a duplicate row has no editor to move to.
    const imageHref = selection && "image" in selection ? selectHref : null;
    return { row, rowSelected, href: selectHref && rowSelected ? `/upload?batch=${base}` : selectHref, imageHref };
  });
  const selectedIndex = linked.findIndex((entry) => entry.rowSelected);
  // "Next image": the next stored image after the selected row; none on the last.
  const nextHref = selectedIndex < 0 ? null : (linked.slice(selectedIndex + 1).find((entry) => entry.imageHref)?.imageHref ?? null);
  const closeHref = batchId ? `/upload?batch=${batchId}` : "/upload";
  const inline = narrow && selectedIndex >= 0;

  // The ready group: folded unless shown, chosen, holding the selected file, or all that is left.
  const [userOpen, setUserOpen] = useState(false);
  const selectedInGroup = selectedIndex >= 0 && inGroup.has(linked[selectedIndex].row.key);
  const topEmpty = layout.top.length === 0;
  const open = groupOpen({ userOpen, chosen: layoutChosen, selectedInGroup, topEmpty });
  const group = groupCounts(rows, layout.group);
  const hasGroupRow = !topEmpty && group.ready + group.published > 0;
  const groupLabelKey = group.ready > 0 && group.published > 0 ? "both" : group.ready > 0 ? "ready" : "published";

  // Focus to restore after a re-render: the group row after Hide (it may have moved), the list head after
  // "Back to the usual order" (the button is gone).
  const listRef = useRef<HTMLUListElement>(null);
  const headRef = useRef<HTMLParagraphElement>(null);
  const groupButtonRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<"group" | "head" | null>(null);
  useEffect(() => {
    const target = pendingFocus.current === "group" ? groupButtonRef.current : pendingFocus.current === "head" ? headRef.current : null;
    pendingFocus.current = null;
    if (target && document.activeElement !== target) target.focus();
  });

  function toggleGroup() {
    if (!open) {
      setUserOpen(true);
      return;
    }
    setUserOpen(false);
    pendingFocus.current = "group";
    if (readyFirst) back();
    // Hide deselects a file inside the group, so the panel does not stay open on a hidden row.
    if (selectedInGroup) router.push(closeHref, { scroll: false });
  }

  function backToUsual() {
    pendingFocus.current = "head";
    back();
  }

  // After a to-do item is chosen: the list scrolls into view and focus moves to the first of its files.
  const firstChosenKey = chosen ? ordered.find((row) => COUNTED_AS[row.kind] === chosen)?.key : undefined;
  const onChoice = useEffectEvent(() => {
    const list = listRef.current;
    if (!list || !firstChosenKey) return;
    headRef.current?.scrollIntoView({ block: "start" });
    list.querySelector<HTMLElement>(`[data-key="${CSS.escape(firstChosenKey)}"] .file-row-body`)?.focus({ preventScroll: true });
  });
  useEffect(() => {
    if (choice > 0) onChoice();
  }, [choice]);

  let panel = null;
  if (selected && selectedKind) {
    panel = (
      <UploadDetails
        key={selected.id}
        image={selected}
        draft={draft}
        kind={selectedKind}
        failureReason={selectedRow?.failureReason ?? null}
        paidPrice={paidPrice}
        nextHref={nextHref}
        closeHref={closeHref}
        inline={inline}
      />
    );
  } else if (duplicateRow?.existing) {
    panel = (
      <DuplicateAlert
        key={duplicateRow.key}
        rowKey={duplicateRow.key}
        filename={duplicateRow.filename}
        existing={duplicateRow.existing}
        closeHref={closeHref}
        paidPrice={paidPrice}
      />
    );
  }

  // One flat keyed list, so the group row keeps its element (and focus) when it moves.
  const groupRow = hasGroupRow && (
    <li key="group" className="file-group">
      <button type="button" ref={groupButtonRef} aria-expanded={open} onClick={toggleGroup}>
        <span className="file-group-counts">
          {t.rich(`group.${groupLabelKey}`, { ready: group.ready, published: group.published, b: (chunks) => <b>{chunks}</b> })}
        </span>{" "}
        <span className="file-group-action">{open ? t("group.hide") : t("group.show")}</span>
      </button>
    </li>
  );
  const items = linked.flatMap(({ row, rowSelected, href }) => [
    // The group row comes just before the group's first row: at the end, or first for "ready to publish".
    row.key === layout.group[0] && groupRow,
    <FileRow key={row.key} row={row} href={href} selected={rowSelected} hidden={!open && inGroup.has(row.key) && sectionOf(row.kind) === "group"} />,
    // Not a live region inside the live list: the panel announces its own save status.
    inline && rowSelected && (
      <li key="details" className="file-row-details" aria-live="off">
        {panel}
      </li>
    ),
  ]);

  return (
    <div className="upload" data-panel={panel && !inline ? "open" : undefined}>
      <div className="upload-main">
        {showSettings && (
          <section className="batch-settings" aria-labelledby="batch-settings-heading">
            <h2 id="batch-settings-heading" className="section-title">
              {t("settings.heading")}
            </h2>
            <p className="access-hint">{t("settings.intro")}</p>
            <BatchSettingsFields value={settings} onChange={setSettings} activeClients={activeClients} paidPrice={paidPrice} />
          </section>
        )}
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

        {hasRows && (
          <div className="file-list-head">
            <p ref={headRef} tabIndex={-1}>
              {chosen
                ? t("order.chosen", { n: counts.total, count: counts[chosen], label: t(`count.${chosen}`, { n: counts[chosen] }) })
                : t(topEmpty ? "order.none" : "order.usual", { n: counts.total })}
            </p>
            {chosen && (
              <Button variant="tertiary" data-size="sm" onClick={backToUsual}>
                {t("order.back")}
              </Button>
            )}
          </div>
        )}

        {/* Always present, so screen readers announce rows as they are added and change state. */}
        <ul ref={listRef} className="file-list" aria-label={t("files")} aria-live="polite" hidden={!hasRows}>
          {items}
        </ul>
      </div>

      {!inline && panel}
    </div>
  );
}

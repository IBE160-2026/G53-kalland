"use client";

import { useState, useTransition } from "react";
import NextLink from "next/link";
import { useTranslations } from "next-intl";
import { Alert, Button } from "@digdir/designsystemet-react";
import { ContextSidebar } from "@/app/_components/shell/sidebar";
import { retryFailedAction } from "./actions";
import { countRows } from "./batch-progress";
import { useBatchRows, type OpenBatch } from "./upload-queue";
import { useUploadView } from "./upload-view";

// A batch in the list, named and described by the page (server time, Oslo days).
export type BatchLink = { id: string; name: string; sub: string; fileCount: number };

const TODO = [
  { key: "failed", tone: "danger" },
  { key: "needAltText", tone: "warning" },
  { key: "readyToPublish", tone: "success" },
  { key: "stillProcessing", tone: "quiet" },
  { key: "notAdded", tone: "quiet" },
] as const;

// The Upload sidebar (UX-DR-26, UX-DR-30): "New batch" on top, "To do in this batch" with the same counts
// as the progress legend, then "Your batches" and "Other staff", newest first. Each to-do item is a toggle
// that moves its files to the top of the file list; pressing it again gives the usual order back (Story 3.6).
// Under the failed item, "Try the n failed again" retries the open batch's failed drafts (Story 3.9).
export function BatchSidebar({ batch, own, other }: { batch: OpenBatch | null; own: BatchLink[]; other: BatchLink[] }) {
  const t = useTranslations("upload");
  const counts = countRows(useBatchRows(batch).rows);
  const { chosen, choose } = useUploadView();
  const currentBatchId = batch?.id ?? null;
  const todo = TODO.filter(({ key }) => counts[key] > 0);
  return (
    <ContextSidebar label={t("sidebar")} toggleLabel={t("sidebarToggle")}>
      <ul className="batch-list batch-list-new">
        <li>
          <NextLink href="/upload" aria-current={currentBatchId === null ? "page" : undefined}>
            {t("newBatch")}
          </NextLink>
        </li>
      </ul>

      <section className="sidebar-section">
        <h2 className="sidebar-heading">{t("todo.title")}</h2>
        {todo.length === 0 ? (
          <p className="muted">{counts.total === 0 ? t("todo.empty") : t("todo.allDone")}</p>
        ) : (
          <ul className="todo-list">
            {todo.map(({ key, tone }) => (
              <li key={key} data-tone={tone}>
                <button type="button" className="todo-item" aria-pressed={chosen === key} onClick={() => choose(key)}>
                  <span className="todo-number">{counts[key]}</span>
                  <span className="todo-text">
                    <span className="todo-label">{t(`count.${key}`, { n: counts[key] })}</span>
                    <small>{t(`todo.hint.${key}`)}</small>
                  </span>
                </button>
                {key === "failed" && batch && <RetryBatch batchId={batch.id} failed={counts.failed} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      <BatchGroup heading={t("batches.own")} empty={t("batches.ownEmpty")} batches={own} currentBatchId={currentBatchId} />
      <BatchGroup heading={t("batches.other")} empty={t("batches.otherEmpty")} batches={other} currentBatchId={currentBatchId} />
    </ContextSidebar>
  );
}

// The server picks the batch's failed drafts; the count is only the label.
function RetryBatch({ batchId, failed }: { batchId: string; failed: number }) {
  const t = useTranslations();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function retry() {
    startTransition(async () => {
      const result = await retryFailedAction({ batchId });
      setError(result.error ?? null);
    });
  }

  return (
    <div className="todo-retry">
      <Button type="button" variant="secondary" data-size="sm" loading={pending} disabled={pending} onClick={retry}>
        {pending ? t("upload.retry.pending") : t("upload.retry.batch", { n: failed })}
      </Button>
      {error && (
        <Alert role="alert" data-color="danger" data-size="sm">
          {t(error)}
        </Alert>
      )}
    </div>
  );
}

function BatchGroup({
  heading,
  empty,
  batches,
  currentBatchId,
}: {
  heading: string;
  empty: string;
  batches: BatchLink[];
  currentBatchId: string | null;
}) {
  const t = useTranslations("upload.batches");
  return (
    <section className="sidebar-section">
      <h2 className="sidebar-heading">{heading}</h2>
      {batches.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <ul className="batch-list">
          {batches.map((batch) => (
            <li key={batch.id}>
              <NextLink href={`/upload?batch=${batch.id}`} aria-current={batch.id === currentBatchId ? "page" : undefined}>
                <span className="batch-list-text">
                  <span className="batch-list-name">{batch.name}</span>
                  <small>{batch.sub}</small>
                </span>
                <span className="batch-list-count" aria-hidden="true">
                  {batch.fileCount}
                </span>
                <span className="visually-hidden">{t("fileCount", { n: batch.fileCount })}</span>
              </NextLink>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

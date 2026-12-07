"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { BatchSettings, ExistingImage, UploadRow } from "@/modules/images";
import { startUpload, type StartUploadResult } from "./actions";
import { mergeRows, removeRow, type BatchRow, type LocalRow } from "./batch-progress";

// The server refuses larger files too; checking here first spares sending them.
const MAX_FILE_BYTES = 50 * 1024 * 1024;
// The most rows one Server Action call creates; larger selections go in groups.
const GROUP_SIZE = 500;

type UploadResponse =
  | { status: "ready" | "failed"; title: string | null; thumbnailUrl: string; failureReason: UploadRow["failureReason"] }
  | { status: "rejected"; reason: string; existing?: ExistingImage | null }
  | { error?: string };

// A file sent from this browser. `run` is the batch id, or for a new batch the fresh run that creates it;
// `batchId` is set once the batch exists.
export type QueueEntry = LocalRow & { run: string; batchId: string | null };

type UploadQueue = {
  entries: QueueEntry[];
  // The run of the fresh Upload page ("New batch"); null until a file is added there.
  freshRun: string | null;
  // `settings` are the new-batch form's, used only when the files start a new batch (Story 3.7).
  addFiles: (batchId: string | null, files: File[], settings?: BatchSettings) => void;
  // Called when the fresh page closes: files added on the next fresh page start another batch.
  endFreshRun: () => void;
  // "Remove from this list" (Story 3.2): drops a row that was not added.
  remove: (key: string) => void;
  // Files waiting or sending; while there are any, leaving the app asks first (FR-15, D-128).
  uploadingCount: number;
  // "Log out anyway" (D-128): aborts the file sending, drops the waiting files and sends nothing more.
  cancelUploads: () => void;
};

const Context = createContext<UploadQueue | null>(null);

export function useUploadQueue(): UploadQueue {
  const context = useContext(Context);
  if (!context) throw new Error("useUploadQueue must be inside <UploadQueueProvider>.");
  return context;
}

// The files still waiting or sending, or 0 outside the provider (the client shell has none), so the
// account menu asks before Log out drops them (D-128).
export function useUploadingCount(): number {
  return useContext(Context)?.uploadingCount ?? 0;
}

const noCancel = () => {};

// Stops the uploads before Log out anyway; does nothing outside the provider (D-128).
export function useCancelUploads(): () => void {
  return useContext(Context)?.cancelUploads ?? noCancel;
}

// Sends one file as the raw body of a PUT to the upload Route Handler, reporting the share sent, and
// turns the answer into the row's new state. A request that never gets an answer is a lost connection.
// `onStart` hands over the request, so a cancel can abort it.
function sendFile(
  imageId: string,
  file: File,
  onProgress: (percent: number) => void,
  onSent: () => void,
  onStart: (request: XMLHttpRequest) => void,
): Promise<Partial<LocalRow>> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    onStart(request);
    request.open("PUT", `/api/images/${imageId}/file`);
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onProgress(Math.floor((event.loaded / event.total) * 100));
    };
    // Every byte is sent: the server now stores the file and generates its metadata before answering.
    request.upload.onload = () => onSent();
    request.onload = () => {
      let body: UploadResponse | null = null;
      try {
        body = JSON.parse(request.responseText) as UploadResponse;
      } catch {
        body = null;
      }
      if (body && "status" in body && (body.status === "ready" || body.status === "failed")) {
        const { title, thumbnailUrl, failureReason } = body;
        resolve({ phase: "done", result: { processingState: body.status, title, thumbnailUrl, failureReason: failureReason ?? null } });
      } else if (body && "status" in body && body.status === "rejected") {
        resolve({ phase: "rejected", messageKey: `upload.rejected.${body.reason}`, existing: body.existing ?? null });
      } else {
        resolve({ phase: "rejected", messageKey: (body && "error" in body && body.error) || "errors.unexpected" });
      }
    };
    request.onerror = request.onabort = request.ontimeout = () =>
      resolve({ phase: "rejected", messageKey: "upload.rejected.connectionLost" });
    request.send(file);
  });
}

// The upload queue (AD-11, Story 3.1). It lives in the staff layout, so leaving Upload does not stop it:
// the rows are created on the server first (Server Action), then the files upload one at a time, each
// with its % (browser-local). The page refreshes after each file, so server rows catch up. While a file
// is waiting or sending, closing or reloading the tab asks first, and so does Log out (D-128).
export function UploadQueueProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [entries, setEntries] = useState<QueueEntry[]>([]);
  const [freshRun, setFreshRun] = useState<string | null>(null);
  const freshRunRef = useRef<string | null>(null);
  // The batch each run created, and its additions, which run one after another so two quick drops
  // never create two batches.
  const runBatch = useRef(new Map<string, string>());
  // The settings a fresh run creates its batch with, from the new-batch form.
  const runSettings = useRef(new Map<string, BatchSettings>());
  const additions = useRef(new Map<string, Promise<void>>());
  const queue = useRef<{ key: string; imageId: string; file: File }[]>([]);
  const pumping = useRef(false);
  // The request sending a file now, and whether Log out anyway has stopped the queue for good (D-128).
  const sending = useRef<XMLHttpRequest | null>(null);
  const cancelled = useRef(false);
  // Row and run keys. Not crypto.randomUUID(): that needs a secure context. The prefix is unique per mount,
  // so a `?duplicate=<key>` left in the URL from before a reload never matches a newer row.
  const nextKey = useRef(0);
  const [keyPrefix] = useState(() => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);

  const update = useCallback((match: (entry: QueueEntry) => boolean, change: Partial<QueueEntry>) => {
    setEntries((current) => current.map((entry) => (match(entry) ? { ...entry, ...change } : entry)));
  }, []);

  const pump = useCallback(async () => {
    if (pumping.current || cancelled.current) return;
    pumping.current = true;
    for (let next = queue.current.shift(); next; next = queue.current.shift()) {
      const { key } = next;
      update((entry) => entry.key === key, { phase: "sending" });
      let shown = 0;
      const change = await sendFile(next.imageId, next.file, (percent) => {
        if (percent === shown) return;
        shown = percent;
        update((entry) => entry.key === key, { percent });
      }, () => update((entry) => entry.key === key, { phase: "processing" }), (request) => (sending.current = request));
      sending.current = null;
      // Cancelled for Log out anyway: the session is ending, so no row update and no refresh.
      if (cancelled.current) break;
      update((entry) => entry.key === key, change);
      router.refresh();
    }
    pumping.current = false;
  }, [router, update]);

  const add = useCallback(
    async (run: string, files: File[]) => {
      if (cancelled.current) return;
      const added = files.map((file) => ({ key: `file-${keyPrefix}-${nextKey.current++}`, file, tooLarge: file.size > MAX_FILE_BYTES }));
      const batchId = runBatch.current.get(run) ?? null;
      setEntries((current) => [
        ...current,
        ...added.map(({ key, file, tooLarge }): QueueEntry => ({
          key,
          run,
          batchId,
          imageId: null,
          filename: file.name,
          phase: tooLarge ? "rejected" : "waiting",
          percent: 0,
          messageKey: tooLarge ? "upload.rejected.tooLarge" : undefined,
        })),
      ]);
      const toSend = added.filter((entry) => !entry.tooLarge);
      if (toSend.length === 0) return;

      const result = await startUpload({
        batchId: batchId ?? undefined,
        filenames: toSend.map((entry) => entry.file.name),
        settings: batchId ? undefined : runSettings.current.get(run),
      }).catch(
        (): StartUploadResult => ({ ok: false, error: "upload.rejected.connectionLost" }),
      );
      // Log out anyway came while the rows were being created: nothing is queued or sent.
      if (cancelled.current) return;
      const keys = new Set(toSend.map((entry) => entry.key));
      if (!result.ok) {
        update((entry) => keys.has(entry.key), { phase: "rejected", messageKey: result.error });
        return;
      }
      const ids = new Map(toSend.map((entry, i) => [entry.key, result.images[i].id]));
      setEntries((current) =>
        current.map((entry) =>
          entry.run === run ? { ...entry, batchId: result.batchId, imageId: ids.get(entry.key) ?? entry.imageId } : entry,
        ),
      );
      if (!batchId) {
        runBatch.current.set(run, result.batchId);
        // Still on the fresh page that started the batch: open the batch there.
        if (freshRunRef.current === run) router.replace(`/upload?batch=${result.batchId}`, { scroll: false });
      }
      toSend.forEach((entry) => queue.current.push({ key: entry.key, imageId: ids.get(entry.key)!, file: entry.file }));
      void pump();
    },
    [keyPrefix, pump, router, update],
  );

  const addFiles = useCallback(
    (batchId: string | null, files: File[], settings?: BatchSettings) => {
      let run = batchId;
      if (run) runBatch.current.set(run, run);
      else {
        run = freshRunRef.current ?? `new-${keyPrefix}-${nextKey.current++}`;
        freshRunRef.current = run;
        setFreshRun(run);
        // Until the run has created its batch, the latest form values count.
        if (settings && !runBatch.current.has(run)) runSettings.current.set(run, settings);
      }
      for (let start = 0; start < files.length; start += GROUP_SIZE) {
        const group = files.slice(start, start + GROUP_SIZE);
        const runKey = run;
        additions.current.set(runKey, (additions.current.get(runKey) ?? Promise.resolve()).then(() => add(runKey, group)));
      }
    },
    [add, keyPrefix],
  );

  const endFreshRun = useCallback(() => {
    freshRunRef.current = null;
    setFreshRun(null);
  }, []);

  const remove = useCallback((key: string) => {
    setEntries((current) => removeRow(current, key));
  }, []);

  // Log out anyway (D-128). The rows are left as they are: the logout that follows unmounts the queue, and
  // on the next login the batch shows these files as not added. The server already handles a dropped PUT.
  const cancelUploads = useCallback(() => {
    cancelled.current = true;
    queue.current = [];
    sending.current?.abort();
  }, []);

  // Closing or reloading the tab while files upload asks first (FR-15); so does Log out (D-128).
  const uploadingCount = entries.filter((entry) => entry.phase === "waiting" || entry.phase === "sending").length;
  const uploading = uploadingCount > 0;
  useEffect(() => {
    if (!uploading) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [uploading]);

  const value = useMemo(
    () => ({ entries, freshRun, addFiles, endFreshRun, remove, uploadingCount, cancelUploads }),
    [entries, freshRun, addFiles, endFreshRun, remove, uploadingCount, cancelUploads],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

// The open batch as the page loaded it; null on the fresh page ("New batch").
export type OpenBatch = { id: string; own: boolean; rows: UploadRow[] };

// The rows of the open batch: its server rows merged with this browser's rows for it. The sidebar and the
// file list both call this, so the to-do list and the legend count the same rows.
export function useBatchRows(batch: OpenBatch | null): { rows: BatchRow[]; local: QueueEntry[] } {
  const { entries, freshRun } = useUploadQueue();
  const local = useMemo(
    () => entries.filter((entry) => (batch ? entry.batchId === batch.id : freshRun !== null && entry.run === freshRun)),
    [entries, freshRun, batch],
  );
  const rows = useMemo(() => mergeRows(batch?.rows ?? [], local, batch?.own ?? true), [batch, local]);
  return { rows, local };
}

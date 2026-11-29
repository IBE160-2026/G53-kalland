"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { countRows } from "./batch-progress";
import type { TodoKey } from "./file-order";
import { useBatchRows, type OpenBatch } from "./upload-queue";

type UploadView = {
  // The to-do item whose files are at the top of the file list; null for the usual order.
  chosen: TodoKey | null;
  // Grows with each choice, so the file list scrolls into view and focuses the first moved file.
  choice: number;
  // Grows with each choice and each way back the user asks for (not when an item runs out of files), so
  // only those re-lay the list at once; an item that runs out waits until the user is idle.
  order: number;
  choose: (key: TodoKey) => void;
  back: () => void;
};

const Context = createContext<UploadView | null>(null);

export function useUploadView(): UploadView {
  const context = useContext(Context);
  if (!context) throw new Error("useUploadView must be inside <UploadViewProvider>.");
  return context;
}

// The chosen to-do item (Story 3.6), shared by the sidebar's to-do list and the file list, its siblings
// under the Upload page. Keyed by batch on the page, so a choice never carries over to another batch; not
// kept across reloads. Choosing the current item again, or an item whose files are all gone, gives the
// usual order back.
export function UploadViewProvider({ batch, children }: { batch: OpenBatch | null; children: ReactNode }) {
  const counts = countRows(useBatchRows(batch).rows);
  const [chosen, setChosen] = useState<TodoKey | null>(null);
  const [choice, setChoice] = useState(0);
  const [order, setOrder] = useState(0);
  // The chosen item has no files left: it leaves the to-do list, so the usual order comes back.
  if (chosen && counts[chosen] === 0) setChosen(null);

  const value = useMemo(
    () => {
      const back = () => {
        setChosen(null);
        setOrder((n) => n + 1);
      };
      const choose = (key: TodoKey) => {
        if (key === chosen) return back();
        setChosen(key);
        setChoice((n) => n + 1);
        setOrder((n) => n + 1);
      };
      return { chosen, choice, order, choose, back };
    },
    [chosen, choice, order],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

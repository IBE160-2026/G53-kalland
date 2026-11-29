import { COUNTED_AS, type CountKey, type RowKind } from "./batch-progress";

// The order of the Upload file list (Story 3.6, UX-DR-29, UX-DR-50, UX-DR-51). Pure, so the order, the
// frozen order while the user works and the ready group are tested without a browser.

// A to-do item that can be chosen: every count except "published", which is not a to-do.
export type TodoKey = Exclude<CountKey, "published">;

// Row keys in display order: the rows that need the user, then the ready group (ready and published).
export type Layout = { top: string[]; group: string[] };

type Row = { key: string; kind: RowKind };

// The usual order of the rows that need the user: failed, missing alt text, not added, still processing.
const TOP_ORDER: CountKey[] = ["failed", "needAltText", "notAdded", "stillProcessing"];

// Ready and published (archived counts as published) fold into the group; every other row needs the user.
export function sectionOf(kind: RowKind): "top" | "group" {
  const key = COUNTED_AS[kind];
  return key === "readyToPublish" || key === "published" ? "group" : "top";
}

// A row's place inside its section: the chosen item first; in the group, ready before published only
// when "ready to publish" is chosen (otherwise the group keeps upload order).
function rankOf(kind: RowKind, chosen: TodoKey | null): number {
  const key = COUNTED_AS[kind];
  if (sectionOf(kind) === "group") return chosen === "readyToPublish" && key === "published" ? 1 : 0;
  if (key === chosen) return -1;
  return TOP_ORDER.indexOf(key);
}

// The order the list takes when the user is idle. Sorting is stable, so each section keeps upload order.
export function layoutRows(rows: Row[], chosen: TodoKey | null = null): Layout {
  const section = (name: "top" | "group") =>
    rows
      .filter((row) => sectionOf(row.kind) === name)
      .sort((a, b) => rankOf(a.kind, chosen) - rankOf(b.kind, chosen))
      .map((row) => row.key);
  return { top: section("top"), group: section("group") };
}

// The frozen order while the user works: known rows keep their place even when their state changes, gone
// rows leave, and a new row goes at the end of its section, so no existing row moves.
export function reconcile(frozen: Layout, rows: Row[]): Layout {
  const present = new Set(rows.map((row) => row.key));
  const top = frozen.top.filter((key) => present.has(key));
  const group = frozen.group.filter((key) => present.has(key));
  const known = new Set([...frozen.top, ...frozen.group]);
  for (const row of rows) {
    if (!known.has(row.key)) (sectionOf(row.kind) === "top" ? top : group).push(row.key);
  }
  return { top, group };
}

export function sameLayout(a: Layout, b: Layout): boolean {
  const same = (x: string[], y: string[]) => x.length === y.length && x.every((key, i) => key === y[i]);
  return same(a.top, b.top) && same(a.group, b.group);
}

// The group is open when the user chose Show, when "ready to publish" is the chosen item, when the selected
// file is in it, or when no other rows are left (then it has no Show/Hide either).
export function groupOpen({
  userOpen,
  chosen,
  selectedInGroup,
  topEmpty,
}: {
  userOpen: boolean;
  chosen: TodoKey | null;
  selectedInGroup: boolean;
  topEmpty: boolean;
}): boolean {
  return userOpen || chosen === "readyToPublish" || selectedInGroup || topEmpty;
}

// The group row's counts, by the rows' current states.
export function groupCounts(rows: Row[], group: string[]): { ready: number; published: number } {
  const inGroup = new Set(group);
  const counts = { ready: 0, published: 0 };
  for (const row of rows) {
    if (!inGroup.has(row.key)) continue;
    const key = COUNTED_AS[row.kind];
    if (key === "readyToPublish") counts.ready++;
    else if (key === "published") counts.published++;
  }
  return counts;
}

// A file this browser sent changes its row key from the queue's key to the image id once the server lists
// it. The order follows the queue's key throughout, so the row keeps its place (and its React identity).
export function withQueueKeys<T extends { key: string }>(rows: T[], queue: { key: string; imageId: string | null }[]): T[] {
  const queueKey = new Map(queue.filter((entry) => entry.imageId).map((entry) => [entry.imageId, entry.key]));
  return rows.map((row) => {
    const key = queueKey.get(row.key);
    return key && key !== row.key ? { ...row, key } : row;
  });
}

import { describe, expect, it } from "vitest";
import type { RowKind } from "./batch-progress";
import { groupCounts, groupOpen, layoutRows, reconcile, sameLayout, sectionOf, withQueueKeys } from "./file-order";

const row = (key: string, kind: RowKind) => ({ key, kind });

// The I/O matrix batch: ready A, failed B, uploading C, needsAltText D, rejected E, published F.
const mixed = [row("A", "ready"), row("B", "failed"), row("C", "uploading"), row("D", "needsAltText"), row("E", "rejected"), row("F", "published")];

describe("sectionOf", () => {
  it("folds ready, published and archived into the group; every other state needs the user", () => {
    expect(["ready", "published", "archived"].map((kind) => sectionOf(kind as RowKind))).toEqual(["group", "group", "group"]);
    const top: RowKind[] = ["failed", "needsAltText", "rejected", "uploading", "queued", "generating"];
    expect(top.map(sectionOf)).toEqual(top.map(() => "top"));
  });
});

describe("layoutRows", () => {
  it("puts failed, missing alt text, not added and still processing first, and groups ready and published", () => {
    expect(layoutRows(mixed)).toEqual({ top: ["B", "D", "E", "C"], group: ["A", "F"] });
  });

  it("keeps upload order inside each section", () => {
    const rows = [row("q", "queued"), row("f1", "failed"), row("g", "generating"), row("p", "published"), row("f2", "failed"), row("r", "ready")];
    expect(layoutRows(rows)).toEqual({ top: ["f1", "f2", "q", "g"], group: ["p", "r"] });
  });

  it("moves the chosen item's rows to the top and keeps the rest in the usual order", () => {
    const rows = [...mixed, row("D2", "needsAltText"), row("B2", "failed")];
    expect(layoutRows(rows, "needAltText")).toEqual({ top: ["D", "D2", "B", "B2", "E", "C"], group: ["A", "F"] });
    expect(layoutRows(rows, "stillProcessing").top).toEqual(["C", "B", "B2", "D", "D2", "E"]);
  });

  it("puts ready rows before published rows when ready to publish is chosen", () => {
    const rows = [row("P1", "published"), row("R1", "ready"), row("X", "archived"), row("R2", "ready")];
    expect(layoutRows(rows, "readyToPublish").group).toEqual(["R1", "R2", "P1", "X"]);
    expect(layoutRows(rows).group).toEqual(["P1", "R1", "X", "R2"]);
  });

  it("has an empty top when every row is ready or published", () => {
    expect(layoutRows([row("a", "ready"), row("b", "ready"), row("c", "ready")])).toEqual({ top: [], group: ["a", "b", "c"] });
  });
});

describe("reconcile", () => {
  const frozen = layoutRows(mixed);

  it("keeps a row in place when its state changes while the user is busy", () => {
    const changed = mixed.map((r) => (r.key === "B" ? row("B", "ready") : r));
    expect(reconcile(frozen, changed)).toEqual(frozen);
    // Once idle, the fresh order moves B into the group.
    expect(layoutRows(changed)).toEqual({ top: ["D", "E", "C"], group: ["A", "B", "F"] });
  });

  it("adds a new row at the end of its section without moving existing rows", () => {
    expect(reconcile(frozen, [...mixed, row("N", "uploading")])).toEqual({ top: ["B", "D", "E", "C", "N"], group: ["A", "F"] });
    expect(reconcile(frozen, [...mixed, row("N", "failed")])).toEqual({ top: ["B", "D", "E", "C", "N"], group: ["A", "F"] });
    expect(reconcile(frozen, [...mixed, row("N", "ready")])).toEqual({ top: ["B", "D", "E", "C"], group: ["A", "F", "N"] });
  });

  it("keeps a new row where it was put once its state changes", () => {
    const added = reconcile(frozen, [...mixed, row("N", "uploading")]);
    expect(reconcile(added, [...mixed, row("N", "failed")])).toEqual(added);
  });

  it("drops rows that are gone", () => {
    expect(reconcile(frozen, mixed.filter((r) => r.key !== "E" && r.key !== "A"))).toEqual({ top: ["B", "D", "C"], group: ["F"] });
  });

  it("keeps the chosen order and adds a new row at the end of its section", () => {
    const chosen = layoutRows(mixed, "needAltText");
    expect(reconcile(chosen, [...mixed, row("N", "needsAltText")]).top).toEqual(["D", "B", "E", "C", "N"]);
  });
});

describe("sameLayout", () => {
  it("compares both sections key by key", () => {
    expect(sameLayout(layoutRows(mixed), { top: ["B", "D", "E", "C"], group: ["A", "F"] })).toBe(true);
    expect(sameLayout(layoutRows(mixed), { top: ["B", "D", "E", "C"], group: ["F", "A"] })).toBe(false);
    expect(sameLayout(layoutRows(mixed), { top: ["B", "D", "E"], group: ["A", "F", "C"] })).toBe(false);
  });
});

describe("groupOpen", () => {
  const closed = { userOpen: false, chosen: null, selectedInGroup: false, topEmpty: false };

  it("is folded in the usual order", () => {
    expect(groupOpen(closed)).toBe(false);
    expect(groupOpen({ ...closed, chosen: "failed" })).toBe(false);
  });

  it("opens on Show, on ready to publish, with a selected file inside, or when nothing else is left", () => {
    expect(groupOpen({ ...closed, userOpen: true })).toBe(true);
    expect(groupOpen({ ...closed, chosen: "readyToPublish" })).toBe(true);
    expect(groupOpen({ ...closed, selectedInGroup: true })).toBe(true);
    expect(groupOpen({ ...closed, topEmpty: true })).toBe(true);
  });
});

describe("groupCounts", () => {
  it("counts the group's ready and published rows, archived as published", () => {
    const rows = [...mixed, row("X", "archived")];
    expect(groupCounts(rows, ["A", "F", "X"])).toEqual({ ready: 1, published: 2 });
  });

  it("counts by current state, so a frozen group row that needs the user again is left out", () => {
    const rows = mixed.map((r) => (r.key === "A" ? row("A", "needsAltText") : r));
    expect(groupCounts(rows, ["A", "F"])).toEqual({ ready: 0, published: 1 });
  });
});

describe("withQueueKeys", () => {
  it("keys a server row by the queue key of the file this browser sent, and leaves other rows alone", () => {
    const rows = [row("img-1", "ready"), row("img-2", "failed"), row("q-3", "uploading")];
    const queue = [{ key: "q-1", imageId: "img-1" }, { key: "q-3", imageId: null }];
    expect(withQueueKeys(rows, queue).map((r) => r.key)).toEqual(["q-1", "img-2", "q-3"]);
  });
});

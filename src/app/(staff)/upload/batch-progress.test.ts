import { describe, expect, it } from "vitest";
import type { UploadRow } from "@/modules/images";
import {
  batchNameParts,
  batchWhen,
  countRows,
  countStates,
  kindOf,
  mergeRows,
  publishAction,
  removeRow,
  rowMessage,
  selectionOf,
  whatIsLeft,
  type BatchCounts,
  type LocalRow,
} from "./batch-progress";

function server(id: string, row: Partial<UploadRow> = {}): UploadRow {
  return {
    id,
    filename: `${id}.png`,
    title: null,
    status: "draft",
    processingState: "ready",
    failureReason: null,
    hasAltText: true,
    thumbnailUrl: `/api/images/${id}/thumbnail`,
    ...row,
  };
}

function local(key: string, row: Partial<LocalRow> = {}): LocalRow {
  return { key, imageId: null, filename: `${key}.png`, phase: "waiting", percent: 0, ...row };
}

const zero: BatchCounts = { failed: 0, needAltText: 0, readyToPublish: 0, stillProcessing: 0, notAdded: 0, published: 0, total: 0 };

describe("kindOf", () => {
  it.each([
    [{ status: "draft", processingState: "ready", hasAltText: true }, "ready"],
    [{ status: "draft", processingState: "ready", hasAltText: false }, "needsAltText"],
    [{ status: "draft", processingState: "failed", hasAltText: false }, "failed"],
    [{ status: "draft", processingState: "queued", hasAltText: false }, "queued"],
    [{ status: "draft", processingState: "generating", hasAltText: false }, "generating"],
    [{ status: "draft", processingState: "uploading", hasAltText: false }, "uploading"],
    [{ status: "published", processingState: "ready", hasAltText: false }, "published"],
    [{ status: "archived", processingState: "ready", hasAltText: true }, "archived"],
  ] as const)("%o is %s", (row, kind) => {
    expect(kindOf(row)).toBe(kind);
  });
});

describe("countRows", () => {
  it("counts Ready and need alt text apart, and every processing state as still processing", () => {
    const kinds = ["ready", "ready", "needsAltText", "failed", "uploading", "queued", "generating", "rejected", "published", "archived"] as const;
    expect(countRows(kinds.map((kind) => ({ kind })))).toEqual({
      failed: 1,
      needAltText: 1,
      readyToPublish: 2,
      stillProcessing: 3,
      notAdded: 1,
      published: 2,
      total: 10,
    });
  });
});

describe("countStates", () => {
  it("weights grouped rows by their count, as the batch list does", () => {
    expect(
      countStates([
        { status: "draft", processingState: "ready", hasAltText: true, count: 41 },
        { status: "draft", processingState: "ready", hasAltText: false, count: 12 },
        { status: "draft", processingState: "failed", hasAltText: false, count: 3 },
      ]),
    ).toEqual({ ...zero, readyToPublish: 41, needAltText: 12, failed: 3, total: 56 });
  });

  it("gives the same counts for the same files, whether listed row by row or grouped", () => {
    const rows = mergeRows([server("a"), server("b", { hasAltText: false }), server("c", { processingState: "failed" })], [], true);
    const grouped = countStates([
      { status: "draft", processingState: "ready", hasAltText: true, count: 1 },
      { status: "draft", processingState: "ready", hasAltText: false, count: 1 },
      { status: "draft", processingState: "failed", hasAltText: false, count: 1 },
    ]);
    expect(countRows(rows)).toEqual(grouped);
  });
});

describe("whatIsLeft", () => {
  it.each([
    [{ ...zero, stillProcessing: 1, failed: 2 }, { key: "processing" }],
    [{ ...zero, failed: 2, needAltText: 3, readyToPublish: 5 }, { key: "needYou", n: 5 }],
    [{ ...zero, readyToPublish: 4, published: 1 }, { key: "readyToPublish", n: 4 }],
    [{ ...zero, published: 6 }, { key: "allPublished" }],
    [{ ...zero, notAdded: 2, published: 1 }, { key: "allPublished" }],
  ])("%o → %o", (counts, expected) => {
    expect(whatIsLeft(counts)).toEqual(expected);
  });
});

describe("mergeRows", () => {
  it("keeps server rows in upload order and shows their tags", () => {
    const rows = mergeRows(
      [server("a", { title: "Harbour" }), server("b", { processingState: "generating", hasAltText: false }), server("c", { status: "published" })],
      [],
      true,
    );
    expect(rows.map(({ key, kind, title, imageId }) => ({ key, kind, title, imageId }))).toEqual([
      { key: "a", kind: "ready", title: "Harbour", imageId: "a" },
      { key: "b", kind: "generating", title: null, imageId: "b" },
      { key: "c", kind: "published", title: null, imageId: "c" },
    ]);
  });

  it("shows this browser's % while the server row is still uploading", () => {
    const [row] = mergeRows([server("a", { processingState: "uploading", thumbnailUrl: null })], [local("k", { imageId: "a", phase: "sending", percent: 64 })], true);
    expect(row).toMatchObject({ key: "k", kind: "uploading", percent: 64, imageId: null });
  });

  it("shows Generating, without a %, once every byte is sent and the answer is pending", () => {
    const [row] = mergeRows(
      [server("a", { processingState: "uploading", thumbnailUrl: null })],
      [local("k", { imageId: "a", phase: "processing", percent: 100 })],
      true,
    );
    expect(row).toMatchObject({ key: "k", kind: "generating", percent: null, imageId: null });
  });

  it("lets the server row win once it is past uploading", () => {
    const [row] = mergeRows(
      [server("a", { hasAltText: false })],
      [local("k", { imageId: "a", phase: "done", result: { processingState: "ready", title: "T", thumbnailUrl: "/t", failureReason: null } })],
      true,
    );
    expect(row).toMatchObject({ key: "a", kind: "needsAltText", imageId: "a" });
  });

  it("shows the upload answer until the server rows catch up, and appends rows the server does not list", () => {
    const rows = mergeRows(
      [server("a", { processingState: "uploading", thumbnailUrl: null })],
      [
        local("k1", { imageId: "a", phase: "done", result: { processingState: "failed", title: "Kept", thumbnailUrl: "/a", failureReason: "timeout" } }),
        local("k2", { imageId: "b", phase: "waiting" }),
        local("k3", { phase: "rejected", messageKey: "upload.rejected.tooLarge" }),
      ],
      true,
    );
    expect(rows.map(({ key, kind, imageId, title, messageKey }) => ({ key, kind, imageId, title, messageKey }))).toEqual([
      { key: "k1", kind: "failed", imageId: "a", title: "Kept", messageKey: null },
      { key: "k2", kind: "uploading", imageId: null, title: null, messageKey: null },
      { key: "k3", kind: "rejected", imageId: null, title: null, messageKey: "upload.rejected.tooLarge" },
    ]);
  });

  it("says a stored uploading row of the user's own batch lost its connection, but shows it as uploading in another user's batch", () => {
    const stored = [server("a", { processingState: "uploading", thumbnailUrl: null })];
    expect(mergeRows(stored, [], true)[0]).toMatchObject({ kind: "rejected", messageKey: "upload.rejected.connectionLost" });
    expect(mergeRows(stored, [], false)[0]).toMatchObject({ kind: "uploading", percent: null, messageKey: null });
  });

  it("carries the failure reason from the server row, and from the upload answer until the server catches up", () => {
    const rows = mergeRows(
      [server("a", { processingState: "failed", failureReason: "interrupted" }), server("b", { processingState: "uploading", thumbnailUrl: null })],
      [local("k", { imageId: "b", phase: "done", result: { processingState: "failed", title: null, thumbnailUrl: "/b", failureReason: "refused" } })],
      true,
    );
    expect(rows.map(({ key, kind, failureReason }) => ({ key, kind, failureReason }))).toEqual([
      { key: "a", kind: "failed", failureReason: "interrupted" },
      { key: "k", kind: "failed", failureReason: "refused" },
    ]);
  });

  it("carries a duplicate's stored twin on its rejected row, and nothing when it was not found", () => {
    const existing = { id: "twin", title: "Harbour", alt: "Harbour", status: "archived", visibility: "public", priceTier: "paid" } as const;
    const rows = mergeRows(
      [],
      [
        local("dup", { phase: "rejected", messageKey: "upload.rejected.duplicate", existing }),
        local("gone", { phase: "rejected", messageKey: "upload.rejected.duplicate", existing: null }),
      ],
      true,
    );
    expect(rows.map(({ key, kind, existing: twin }) => ({ key, kind, existing: twin }))).toEqual([
      { key: "dup", kind: "rejected", existing },
      { key: "gone", kind: "rejected", existing: null },
    ]);
  });
});

describe("rowMessage", () => {
  it("gives a failed row the failure message with its plain reason", () => {
    expect(rowMessage({ kind: "failed", messageKey: null, failureReason: "rate_limit" })).toEqual({
      key: "upload.failure.message",
      reasonKey: "upload.failure.reason.rate_limit",
    });
  });

  it("prefers a rejection message, then says when alt text is missing, and is empty otherwise", () => {
    expect(rowMessage({ kind: "rejected", messageKey: "upload.rejected.duplicate", failureReason: null })).toEqual({
      key: "upload.rejected.duplicate",
    });
    expect(rowMessage({ kind: "needsAltText", messageKey: null, failureReason: null })).toEqual({ key: "upload.meta.altTextMissing" });
    expect(rowMessage({ kind: "ready", messageKey: null, failureReason: null })).toBeNull();
    expect(rowMessage({ kind: "failed", messageKey: null, failureReason: null })).toBeNull();
  });
});

describe("selectionOf and removeRow", () => {
  const existing = { id: "twin", title: null, alt: "Untitled image", status: "draft", visibility: "internal", priceTier: "free" } as const;

  it("selects a stored image by id, a duplicate with a found twin by its row key, and nothing else", () => {
    expect(selectionOf({ key: "a", imageId: "a", kind: "failed", existing: null })).toEqual({ image: "a" });
    expect(selectionOf({ key: "k", imageId: null, kind: "rejected", existing })).toEqual({ duplicate: "k" });
    expect(selectionOf({ key: "k", imageId: null, kind: "rejected", existing: null })).toBeNull();
    expect(selectionOf({ key: "k", imageId: null, kind: "uploading", existing: null })).toBeNull();
  });

  it("drops a removed row from the list and the counts", () => {
    const local1 = [
      local("ok", { imageId: "a", phase: "done", result: { processingState: "ready", title: null, thumbnailUrl: "/a", failureReason: null } }),
      local("dup", { phase: "rejected", messageKey: "upload.rejected.duplicate", existing }),
    ];
    expect(countRows(mergeRows([], local1, true))).toMatchObject({ notAdded: 1, readyToPublish: 1, total: 2 });
    const rows = mergeRows([], removeRow(local1, "dup"), true);
    expect(rows.map((row) => row.key)).toEqual(["ok"]);
    expect(countRows(rows)).toEqual({ ...zero, readyToPublish: 1, total: 1 });
  });
});

describe("batch names and dates (Oslo time)", () => {
  it("names the batch from its start time", () => {
    // 09:31 UTC is 10:31 in Oslo in winter.
    expect(batchNameParts(new Date("2026-11-29T09:31:00Z"))).toEqual({ date: "29 Nov", time: "10:31" });
    // Past midnight in Oslo while still the day before in UTC.
    expect(batchNameParts(new Date("2026-12-31T23:30:00Z"))).toEqual({ date: "1 Jan", time: "00:30" });
  });

  it.each([
    ["2026-11-29T00:10:00Z", { key: "today" }],
    ["2026-11-28T23:00:00Z", { key: "today" }],
    ["2026-11-28T22:59:00Z", { key: "yesterday" }],
    ["2026-11-27T23:30:00Z", { key: "yesterday" }],
    ["2026-11-27T22:30:00Z", { key: "date", date: "27 Nov" }],
    ["2026-11-16T10:00:00Z", { key: "date", date: "16 Nov" }],
  ])("a batch from %s is %o on 29 Nov at 14:00", (createdAt, expected) => {
    expect(batchWhen(new Date(createdAt), new Date("2026-11-29T13:00:00Z"))).toEqual(expected);
  });
});

describe("publishAction", () => {
  it.each([
    [{ status: "draft", processingState: "ready" }, "enabled"],
    [{ status: "draft", processingState: "failed" }, "enabled"],
    [{ status: "draft", processingState: "queued" }, "notReady"],
    [{ status: "draft", processingState: "generating" }, "notReady"],
    [{ status: "draft", processingState: "uploading" }, "notReady"],
    [{ status: "published", processingState: "ready" }, "hidden"],
    [{ status: "archived", processingState: "ready" }, "hidden"],
  ] as const)("%o → %s", (image, expected) => {
    expect(publishAction(image)).toBe(expected);
  });
});

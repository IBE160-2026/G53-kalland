"use client";

import Image from "next/image";
import NextLink from "next/link";
import { useTranslations } from "next-intl";
import { StatusTag } from "@/app/_components/status-tag";
import { rowMessage, type BatchRow, type RowKind } from "./batch-progress";

// Rows whose title (or "Untitled image") leads, with the file name on the meta line.
const STORED: RowKind[] = ["ready", "needsAltText", "failed", "published", "archived"];

// A file row (UX-DR-28): 52 px thumb, title or file name, meta line, message line and a text status tag.
// A stored file, or a duplicate whose stored twin was found, is a link that selects it; the selected row's
// link deselects it. A duplicate also links to its twin in the Library, beside the row link (links do not
// nest). Every text is rendered as escaped React text: file names, embedded titles and AI output are untrusted.
// A row in the folded ready group is hidden, not removed (Story 3.6); `data-key` lets the list focus a row,
// so a row that is not a link takes programmatic focus too.
export function FileRow({ row, href, selected, hidden = false }: { row: BatchRow; href: string | null; selected: boolean; hidden?: boolean }) {
  const t = useTranslations();
  const stored = STORED.includes(row.kind);
  const primary = stored ? (row.title ?? t("upload.untitled")) : row.filename;
  let meta: string;
  if (stored) meta = row.filename;
  else if (row.kind === "rejected") meta = t("upload.notAdded");
  else if (row.kind === "uploading") {
    meta = row.percent === null ? t("upload.meta.notSentYet") : t("upload.meta.uploaded", { percent: row.percent });
  } else meta = t(`upload.meta.${row.kind}`);
  const parts = rowMessage(row);
  const message = parts && t(parts.key, { name: row.filename, reason: parts.reasonKey ? t(parts.reasonKey) : "" });

  const content = (
    <>
      <span className="file-row-thumb">
        {row.thumbnailUrl && <Image src={row.thumbnailUrl} alt={row.filename} width={52} height={52} unoptimized />}
      </span>
      <span className="file-row-text">
        <span className="file-row-title">{primary}</span>
        {/* The file list is a live region: each % step is not announced, only state changes. */}
        <span className="file-row-meta" aria-hidden={row.percent !== null || undefined}>
          {meta}
        </span>
        {message && <span className="file-row-message">{message}</span>}
      </span>
      <StatusTag className="file-row-tag" state={row.kind}>
        {t(`upload.tag.${row.kind}`)}
      </StatusTag>
    </>
  );

  return (
    <li className="file-row" data-kind={row.kind} data-key={row.key} data-selected={selected || undefined} hidden={hidden}>
      {href ? (
        <NextLink className="file-row-body" href={href} scroll={false} aria-current={selected ? "true" : undefined}>
          {content}
        </NextLink>
      ) : (
        <div className="file-row-body" tabIndex={-1}>
          {content}
        </div>
      )}
      {row.existing && (
        <NextLink className="file-row-extra" href={`/library?image=${row.existing.id}`}>
          {t("upload.duplicate.open")}
        </NextLink>
      )}
    </li>
  );
}

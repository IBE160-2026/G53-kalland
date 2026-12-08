"use client";

import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button, Chip, Field, Input, Label, Tag, ValidationMessage } from "@digdir/designsystemet-react";
import type { DraftKeyword } from "@/modules/images";

type Group = { key: string; label: string; keywords: DraftKeyword[] };

// Keywords on Upload (UX-DR-22): `ai` keywords grouped by category (the rows come in category order), with
// "(n of 15)" after the label; embedded, shared and hand-written keywords in their own group. Each chip is "Remove keyword {k}"
// and wraps a long keyword (`data-wrap`); "Add keyword" refuses a duplicate in any letter case with a message under the input, which keeps the typed text (DW-25). Read-only, the chips are plain tags. Keywords are
// untrusted text, rendered escaped. The Library (UX-DR-24) shows one flat list without "(n of 15)"
// (`grouped` false) and puts its changed-field marker after the label (`marker`).
export function KeywordChips({
  keywords,
  editable,
  grouped = true,
  marker,
  onAdd,
  onRemove,
}: {
  keywords: DraftKeyword[];
  editable: boolean;
  grouped?: boolean;
  marker?: ReactNode;
  // Resolves to whether the keyword was saved.
  onAdd: (keyword: string) => Promise<boolean>;
  onRemove: (keywordId: string) => void;
}) {
  const t = useTranslations("upload.edit");
  const id = useId();
  const [draft, setDraft] = useState("");
  // The typed keyword the chips already have, in any letter case; cleared when the input changes.
  const [duplicate, setDuplicate] = useState<string | null>(null);

  const ai = keywords.filter((k) => k.source === "ai");
  // Categories in the order the rows come; an ai keyword without a known category, and every other
  // source, go in the last group.
  const byKey = new Map<string, Group>();
  for (const keyword of keywords) {
    const category = keyword.source === "ai" && keyword.category && t.has(`category.${keyword.category}`) ? keyword.category : null;
    const key = category ?? "own";
    const group = byKey.get(key) ?? { key, label: category ? t(`category.${category}`) : t("ownGroup"), keywords: [] };
    group.keywords.push(keyword);
    byKey.set(key, group);
  }
  const groups = grouped
    ? [...byKey.values()].sort((a, b) => Number(a.key === "own") - Number(b.key === "own"))
    : keywords.length > 0
      ? [{ key: "all", label: "", keywords }]
      : [];

  // The typed keyword stays in the input until it is saved, or while it is refused as a duplicate.
  async function add() {
    const keyword = draft.trim();
    if (!keyword) {
      setDraft("");
      return;
    }
    const existing = keywords.find((k) => k.keyword.toLowerCase() === keyword.toLowerCase());
    if (existing) {
      setDuplicate(existing.keyword);
      return;
    }
    if (await onAdd(keyword)) setDraft("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void add();
  }

  return (
    <div className="keyword-field" role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className="keyword-label">
        {t("keywords")} {grouped && <span className="keyword-count">{t("aiCount", { n: ai.length })}</span>}
        {marker}
      </span>
      {groups.length === 0 && <p className="keyword-empty">{t("noKeywords")}</p>}
      {groups.map((group) => (
        <div key={group.key} className="keyword-group" data-flat={grouped ? undefined : true}>
          {grouped && (
            <span id={`${id}-${group.key}`} className="keyword-group-label">
              {group.label}
            </span>
          )}
          <ul className="keyword-chips" aria-labelledby={grouped ? `${id}-${group.key}` : `${id}-label`}>
            {group.keywords.map((k) => (
              <li key={k.id}>
                {editable ? (
                  <Chip.Removable data-wrap="wrap" aria-label={t("removeKeyword", { keyword: k.keyword })} onClick={() => onRemove(k.id)}>
                    {k.keyword}
                  </Chip.Removable>
                ) : (
                  <Tag data-color="neutral" data-size="sm">
                    {k.keyword}
                  </Tag>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {editable && (
        <Field className="keyword-add">
          <Label htmlFor={`${id}-new`}>{t("newKeyword")}</Label>
          <div className="keyword-add-row">
            <Input
              id={`${id}-new`}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                setDuplicate(null);
              }}
              onKeyDown={onKeyDown}
              {...(duplicate ? { "aria-invalid": true as const } : {})}
            />
            <Button variant="secondary" data-size="sm" onClick={() => void add()}>
              {t("addKeyword")}
            </Button>
          </div>
          {duplicate && <ValidationMessage>{t("duplicateKeyword", { keyword: duplicate })}</ValidationMessage>}
        </Field>
      )}
    </div>
  );
}

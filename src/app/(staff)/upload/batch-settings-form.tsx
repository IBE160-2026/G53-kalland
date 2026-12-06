"use client";

import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Alert, Button, Checkbox, Dialog, Heading, Paragraph, ToggleGroup } from "@digdir/designsystemet-react";
import { AccessControls } from "../library/access-controls";
import { saveBatchSettingsAction } from "./actions";
import { addKeyword, needsConfirm, toBatchSettings, type BatchSettingsValue } from "./batch-settings-value";
import { KeywordChips } from "./keyword-chips";

type Client = { id: string; name: string };

const NO_CHANGES = { visibility: false, clients: false, priceTier: false };

// The batch settings fields (UX-DR-26): the shared access controls (visibility, clients for Restricted
// with the S4 warning, price), AI or manual metadata, place names to the AI (off and disabled with
// Manual), and the keywords added to every image, as chips.
export function BatchSettingsFields({
  value,
  onChange,
  activeClients,
  paidPrice,
}: {
  value: BatchSettingsValue;
  onChange: (value: BatchSettingsValue) => void;
  activeClients: Client[];
  paidPrice: string | null;
}) {
  const t = useTranslations("upload.settings");
  const ids = { metadata: useId(), metadataHint: useId() };
  return (
    <div className="batch-settings-fields">
      <AccessControls
        value={value}
        changed={NO_CHANGES}
        onChange={(access) => onChange({ ...value, ...access })}
        activeClients={activeClients}
        activeLicences={[]}
        paidPrice={paidPrice}
      />
      <div className="access-group">
        <span id={ids.metadata} className="access-label">
          {t("metadata")}
        </span>
        <ToggleGroup
          aria-labelledby={ids.metadata}
          aria-describedby={ids.metadataHint}
          data-size="sm"
          value={value.aiEnabled ? "ai" : "manual"}
          onChange={(choice) => onChange({ ...value, aiEnabled: choice === "ai" })}
        >
          <ToggleGroup.Item value="ai">{t("metadataOption.ai")}</ToggleGroup.Item>
          <ToggleGroup.Item value="manual">{t("metadataOption.manual")}</ToggleGroup.Item>
        </ToggleGroup>
        <p id={ids.metadataHint} className="access-hint">
          {t(value.aiEnabled ? "metadataHint.ai" : "metadataHint.manual")}
        </p>
        <Checkbox
          data-size="sm"
          label={t("placeNames")}
          checked={value.aiEnabled && value.placeNamesToAi}
          disabled={!value.aiEnabled}
          onChange={(event) => onChange({ ...value, placeNamesToAi: event.target.checked })}
        />
      </div>
      <div className="access-group">
        <KeywordChips
          keywords={value.keywords.map((keyword) => ({ id: keyword, keyword, source: "shared", category: null }))}
          editable
          grouped={false}
          onAdd={async (typed) => {
            const keywords = addKeyword(value.keywords, typed);
            if (!keywords) return false;
            if (keywords !== value.keywords) onChange({ ...value, keywords });
            return true;
          }}
          onRemove={(removed) => onChange({ ...value, keywords: value.keywords.filter((keyword) => keyword !== removed) })}
        />
        <p className="access-hint">{t("keywordsHint")}</p>
      </div>
    </div>
  );
}

// "Edit batch settings" (Story 3.7): the fields with Save and Cancel. Save asks first when visibility,
// clients, price or keywords changed and the batch has drafts (UX-DR-46): the primary action overwrites
// the drafts, "Go back" or Escape saves nothing and returns focus to Save. Otherwise Save stores the
// settings for files added later.
export function BatchSettingsEditor({
  batchId,
  version,
  saved,
  draftCount,
  activeClients,
  paidPrice,
  onDone,
}: {
  batchId: string;
  version: number;
  saved: BatchSettingsValue;
  draftCount: number;
  activeClients: Client[];
  paidPrice: string | null;
  onDone: () => void;
}) {
  const t = useTranslations("upload.settings");
  const tAll = useTranslations();
  const headingId = useId();
  const dialogId = useId();
  const saveRef = useRef<HTMLButtonElement>(null);
  const [value, setValue] = useState(saved);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(apply: boolean) {
    setConfirming(false);
    setPending(true);
    setError(null);
    const result = await saveBatchSettingsAction({ batchId, version, settings: toBatchSettings(value), apply }).catch(() => ({
      ok: false as const,
      error: "errors.saveFailed",
    }));
    setPending(false);
    if (result.ok) onDone();
    else setError(result.error);
  }

  function onSave() {
    if (needsConfirm(draftCount, saved, value)) setConfirming(true);
    else void save(false);
  }

  function goBack() {
    setConfirming(false);
    saveRef.current?.focus();
  }

  return (
    <section className="batch-settings" aria-labelledby={headingId}>
      <h2 id={headingId} className="section-title">
        {t("heading")}
      </h2>
      <BatchSettingsFields value={value} onChange={setValue} activeClients={activeClients} paidPrice={paidPrice} />
      {error && (
        <Alert data-color="danger" data-size="sm">
          {tAll(error)}
        </Alert>
      )}
      <div className="dialog-actions">
        <Button ref={saveRef} onClick={onSave} loading={pending} disabled={pending}>
          {t("save")}
        </Button>
        <Button variant="secondary" onClick={onDone} disabled={pending}>
          {t("cancel")}
        </Button>
      </div>
      <Dialog open={confirming} onClose={goBack} closeButton={false} aria-labelledby={dialogId}>
        <Dialog.Block>
          <Heading level={2} data-size="xs" id={dialogId}>
            {t("confirm.title")}
          </Heading>
          <Paragraph>{t("confirm.body", { n: draftCount })}</Paragraph>
        </Dialog.Block>
        <Dialog.Block className="dialog-actions">
          <Button onClick={() => void save(true)}>{t("confirm.confirm")}</Button>
          <Button variant="secondary" onClick={goBack}>
            {t("confirm.goBack")}
          </Button>
        </Dialog.Block>
      </Dialog>
    </section>
  );
}

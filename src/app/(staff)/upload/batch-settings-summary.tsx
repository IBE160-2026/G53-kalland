"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@digdir/designsystemet-react";
import { BatchSettingsEditor } from "./batch-settings-form";
import type { BatchSettingsValue } from "./batch-settings-value";

// An open batch's settings as one line under its title (UX-DR-26): "Restricted: Fjordkaffe AS · Free · AI
// metadata · Place names on · Keywords: fjordkaffe, autumn campaign". The batch owner gets "Edit batch
// settings" as a text action on its own line, which opens the editor in place; other staff see the line
// only. Keywords and client names are untrusted text, rendered escaped.
export function BatchSettingsSummary({
  batchId,
  version,
  settings,
  draftCount,
  canEdit,
  activeClients,
  paidPrice,
}: {
  batchId: string;
  version: number;
  settings: BatchSettingsValue;
  draftCount: number;
  canEdit: boolean;
  activeClients: { id: string; name: string }[];
  paidPrice: string | null;
}) {
  const t = useTranslations("upload.settings.summary");
  const tSettings = useTranslations("upload.settings");
  const [editing, setEditing] = useState(false);
  const editRef = useRef<HTMLButtonElement>(null);

  const visibility =
    settings.visibility !== "restricted"
      ? t(`visibility.${settings.visibility}`)
      : settings.clients.length > 0
        ? t("visibility.restricted", { clients: settings.clients.map((client) => client.name).join(", ") })
        : t("visibility.restrictedNone");
  const parts = [
    visibility,
    t(`price.${settings.priceTier}`),
    t(settings.aiEnabled ? "ai" : "manual"),
    settings.aiEnabled && t(settings.placeNamesToAi ? "placeNamesOn" : "placeNamesOff"),
    settings.keywords.length > 0 && t("keywords", { keywords: settings.keywords.join(", ") }),
  ].filter((part): part is string => Boolean(part));

  function close() {
    setEditing(false);
    // The editor is gone: focus goes back to the action that opened it.
    requestAnimationFrame(() => editRef.current?.focus());
  }

  return (
    <div className="batch-settings-summary">
      <p className="muted">
        <span className="visually-hidden">{t("label")}: </span>
        {parts.join(" · ")}
      </p>
      {canEdit && !editing && (
        <div>
          <Button ref={editRef} variant="tertiary" data-size="sm" onClick={() => setEditing(true)}>
            {tSettings("edit")}
          </Button>
        </div>
      )}
      {canEdit && editing && (
        <BatchSettingsEditor
          batchId={batchId}
          version={version}
          saved={settings}
          draftCount={draftCount}
          activeClients={activeClients}
          paidPrice={paidPrice}
          onDone={close}
        />
      )}
    </div>
  );
}

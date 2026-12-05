"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Alert, Button, Checkbox, Dialog, Field, Fieldset, Heading, Label, Paragraph, Textarea } from "@digdir/designsystemet-react";
import type { LibraryImage } from "@/modules/images";
import { formatOsloDateTime } from "@/modules/shared/time";
import type { ImageLicence } from "./load-image";

const REASON_MAX = 1000;

// The Revoke-licences dialog (FR-25, UX-DR-46, Story 5.7): a danger confirm listing the image's active
// licences, all ticked (untick to revoke for some clients only), what revoking means for this image's
// visibility, the credit note when a ticked licence is paid, and the required reason. "Revoke licences"
// comes first and stays disabled, with its reason shown, until a reason is entered and a licence is
// ticked; "Go back" or Escape cancels, except while the revoke is pending. An archived public image is
// gone for clients without a licence (S3), so it gets the internal note. The panel mounts it afresh (a new `key`) each time it opens.
// Client names and the reason are untrusted text, rendered escaped.
export function RevokeDialog({
  open,
  status,
  visibility,
  licences,
  pending,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  status: LibraryImage["status"];
  visibility: LibraryImage["visibility"];
  licences: ImageLicence[];
  pending: boolean;
  // A message key from the last try, shown in the dialog.
  error: string | null;
  onConfirm: (licenceIds: string[], reason: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("library.revoke");
  const tRoot = useTranslations();
  const headingId = useId();
  const reasonId = useId();
  const blockedId = useId();
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(licences.map((licence) => licence.id)));
  const [reason, setReason] = useState("");

  const chosen = licences.filter((licence) => ticked.has(licence.id));
  const hasReason = reason.trim().length > 0;
  const blocked = chosen.length === 0 ? t("noneTicked") : !hasReason ? t("reasonMissing") : null;
  const paid = chosen.some((licence) => licence.priceMinor > 0);
  const note = status === "archived" && visibility === "public" ? "internal" : visibility;

  function toggle(id: string, on: boolean) {
    setTicked((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <Dialog
      open={open}
      // Escape while pending is ignored, so a refused reason is still shown in the open dialog.
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
      onClose={() => {
        if (!pending) onCancel();
      }}
      closeButton={false} aria-labelledby={headingId} className="revoke-dialog">
      <Dialog.Block>
        <Heading level={2} data-size="xs" id={headingId}>
          {t("title")}
        </Heading>
      </Dialog.Block>
      <Dialog.Block className="revoke-dialog-body">
        <Fieldset>
          <Fieldset.Legend>{t("licences")}</Fieldset.Legend>
          {licences.map((licence) => (
            <Checkbox
              key={licence.id}
              label={t("licence", {
                client: licence.clientName,
                price: licence.priceMinor === 0 ? t("free") : licence.priceLabel,
                date: formatOsloDateTime(licence.createdAt),
              })}
              checked={ticked.has(licence.id)}
              onChange={(event) => toggle(licence.id, event.target.checked)}
              disabled={pending}
            />
          ))}
        </Fieldset>
        <Paragraph data-size="sm">{t(`note.${note}`)}</Paragraph>
        {paid && <Paragraph data-size="sm">{t("credit")}</Paragraph>}
        <Field>
          <Label htmlFor={reasonId}>{t("reason")}</Label>
          <Textarea
            id={reasonId}
            rows={3}
            maxLength={REASON_MAX}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            disabled={pending}
          />
        </Field>
        {error && (
          <Alert data-color="danger" data-size="sm">
            {tRoot(error)}
          </Alert>
        )}
      </Dialog.Block>
      <Dialog.Block className="dialog-actions">
        <Button
          data-color="danger"
          onClick={() => onConfirm(chosen.map((licence) => licence.id), reason)}
          disabled={blocked !== null || pending}
          loading={pending}
          aria-describedby={blocked ? blockedId : undefined}
        >
          {t("confirm")}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={pending}>
          {t("goBack")}
        </Button>
        {blocked && (
          <p id={blockedId} className="panel-reason">
            {blocked}
          </p>
        )}
      </Dialog.Block>
    </Dialog>
  );
}

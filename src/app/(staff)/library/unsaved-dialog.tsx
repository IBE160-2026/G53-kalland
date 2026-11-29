"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { Button, Dialog, Heading, Paragraph } from "@digdir/designsystemet-react";

// The Unsaved-changes dialog (UX-DR-21): opened when staff leave the Library's edit mode with changes.
// Save changes saves and then goes on, Discard drops the changes and goes on, Keep editing or Escape
// stays. The image title is untrusted text, rendered escaped.
export function UnsavedDialog({
  open,
  title,
  saving,
  onSave,
  onDiscard,
  onKeepEditing,
}: {
  open: boolean;
  title: string;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onKeepEditing: () => void;
}) {
  const t = useTranslations("library.unsaved");
  const headingId = useId();
  return (
    <Dialog open={open} onClose={onKeepEditing} closeButton={false} aria-labelledby={headingId} className="unsaved-dialog">
      <Dialog.Block>
        <Heading level={2} data-size="xs" id={headingId}>
          {t("title")}
        </Heading>
        <Paragraph>{t.rich("body", { title, strong: (chunks) => <strong>{chunks}</strong> })}</Paragraph>
      </Dialog.Block>
      <Dialog.Block className="dialog-actions">
        <Button onClick={onSave} loading={saving}>
          {t("save")}
        </Button>
        <Button variant="secondary" onClick={onDiscard} disabled={saving}>
          {t("discard")}
        </Button>
        <Button variant="tertiary" onClick={onKeepEditing} disabled={saving}>
          {t("keepEditing")}
        </Button>
      </Dialog.Block>
    </Dialog>
  );
}

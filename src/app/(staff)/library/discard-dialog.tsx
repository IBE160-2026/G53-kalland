"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { Button, Dialog, Heading, Paragraph } from "@digdir/designsystemet-react";

// The danger confirm dialog for discarding a draft that was never published (UX-DR-46, FR-20, Story 3.12):
// names the image and says the delete is permanent; "Discard draft" first, then "Go back"; Escape means
// Go back. The image title is untrusted text, rendered escaped.
export function DiscardDialog({
  open,
  title,
  pending,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("library.discardDialog");
  const headingId = useId();
  return (
    <Dialog
      open={open}
      // Escape while pending is ignored: the discard is on its way, and the page leaves once it is done.
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
      onClose={() => {
        if (!pending) onCancel();
      }}
      closeButton={false}
      aria-labelledby={headingId}
    >
      <Dialog.Block>
        <Heading level={2} data-size="xs" id={headingId}>
          {t("title")}
        </Heading>
        <Paragraph>{t.rich("body", { title, strong: (chunks) => <strong>{chunks}</strong> })}</Paragraph>
      </Dialog.Block>
      <Dialog.Block className="dialog-actions">
        <Button data-color="danger" onClick={onConfirm} loading={pending} disabled={pending}>
          {t("confirm")}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={pending}>
          {t("goBack")}
        </Button>
      </Dialog.Block>
    </Dialog>
  );
}

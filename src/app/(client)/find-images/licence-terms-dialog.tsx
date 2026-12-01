"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Dialog, Heading, Paragraph } from "@digdir/designsystemet-react";

// "Read the licence terms" (or the shorter `label`, "Read the terms") and the dialog with the licence
// text (UX-DR-35). Escape or Close closes it; focus returns to the button. The text is rendered as escaped React text.
// `ariaLabel` names the button where several sit side by side (one per row of the Licences tab).
export function LicenceTermsDialog({ name, text, label, ariaLabel }: { name: string; text: string; label?: string; ariaLabel?: string }) {
  const t = useTranslations("findImages.licence");
  const headingId = useId();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="tertiary" data-size="sm" aria-label={ariaLabel} onClick={() => setOpen(true)}>
        {label ?? t("readTerms")}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} closeButton={t("close")} aria-labelledby={headingId}>
        <Dialog.Block>
          <Heading level={2} data-size="xs" id={headingId}>
            {t("termsTitle", { name })}
          </Heading>
        </Dialog.Block>
        <Dialog.Block>
          <Paragraph className="licence-text">{text}</Paragraph>
        </Dialog.Block>
      </Dialog>
    </>
  );
}

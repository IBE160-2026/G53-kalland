"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Dialog, Heading, Paragraph } from "@digdir/designsystemet-react";
import { logOut } from "@/app/_components/actions";

// The confirm dialog when staff choose Log out while files upload (Story 3.1 AC 3, D-128): names how many
// files have not finished. "Log out anyway" stops the uploads (onConfirm), then logs out as the menu item
// does; "Stay on this page", the safe choice and focused when the dialog opens, or Escape keeps the uploads
// going. When the last file finishes while it asks, it closes as Stay.
export function LogoutDialog({
  open,
  count,
  onStay,
  onConfirm,
}: {
  open: boolean;
  count: number;
  onStay: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("session.logoutWhileUploading");
  const headingId = useId();
  const bodyId = useId();
  // The text keeps the last count above 0, so it never reads "0 files" while the dialog closes.
  const [shownCount, setShownCount] = useState(count);
  if (count > 0 && count !== shownCount) setShownCount(count);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stayRef = useRef<HTMLButtonElement>(null);

  // Runs after the Dialog's own effect has opened it, so the safe choice gets focus, not the first button.
  useEffect(() => {
    if (open) stayRef.current?.focus();
  }, [open]);

  // Nothing left to lose: closes the <dialog> as Stay does, so onStay returns focus to the account menu.
  useEffect(() => {
    if (open && count === 0) dialogRef.current?.close();
  }, [open, count]);

  return (
    <Dialog ref={dialogRef} open={open} onClose={onStay} closeButton={false} aria-labelledby={headingId} aria-describedby={bodyId}>
      <Dialog.Block>
        <Heading level={2} data-size="xs" id={headingId}>
          {t("title")}
        </Heading>
        <Paragraph id={bodyId}>{t("body", { n: shownCount })}</Paragraph>
      </Dialog.Block>
      <Dialog.Block className="dialog-actions">
        <form action={logOut}>
          <Button type="submit" variant="secondary" onClick={onConfirm}>
            {t("confirm")}
          </Button>
        </form>
        {/* Closes the dialog itself, so Stay and Escape both reach onStay after the browser restores focus. */}
        <Button ref={stayRef} onClick={() => dialogRef.current?.close()}>
          {t("stay")}
        </Button>
      </Dialog.Block>
    </Dialog>
  );
}

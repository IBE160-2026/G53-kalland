"use client";

import { useId, useRef, useState } from "react";
import NextLink from "next/link";
import { Avatar, Button, Dropdown } from "@digdir/designsystemet-react";
import { logOut } from "@/app/_components/actions";
import { useCancelUploads, useUploadingCount } from "@/app/(staff)/upload/upload-queue";
import { LogoutDialog } from "./logout-dialog";

// Avatar and first name; the menu holds Settings for staff (Story 6.3) and Log out (Action log comes later).
// While files upload, Log out asks first instead of dropping them (Story 3.1 AC 3, D-128); the client shell
// has no upload queue, so a contact's Log out never asks.
export function AccountMenu({
  firstName,
  logoutLabel,
  settingsLabel,
}: {
  firstName: string;
  logoutLabel: string;
  // Staff only; a contact's menu has no Settings.
  settingsLabel?: string;
}) {
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const uploading = useUploadingCount();
  const cancelUploads = useCancelUploads();

  function guardLogOut(event: React.MouseEvent) {
    if (uploading === 0) return;
    event.preventDefault();
    setMenuOpen(false);
    setAskOpen(true);
  }

  function stay() {
    setAskOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <>
      <Button ref={triggerRef} className="account-trigger" variant="tertiary" data-size="sm" popoverTarget={menuId}>
        <Avatar aria-hidden="true" data-size="xs">
          {firstName.charAt(0).toUpperCase()}
        </Avatar>
        <span className="account-name">{firstName}</span>
      </Button>
      <Dropdown
        id={menuId}
        data-size="sm"
        placement="bottom-end"
        open={menuOpen}
        onOpen={() => setMenuOpen(true)}
        onClose={() => setMenuOpen(false)}
      >
        <Dropdown.List>
          {settingsLabel && (
            <Dropdown.Item>
              <Dropdown.Button asChild>
                <NextLink href="/settings">{settingsLabel}</NextLink>
              </Dropdown.Button>
            </Dropdown.Item>
          )}
          <Dropdown.Item>
            <form action={logOut}>
              <Dropdown.Button type="submit" onClick={guardLogOut}>
                {logoutLabel}
              </Dropdown.Button>
            </form>
          </Dropdown.Item>
        </Dropdown.List>
      </Dropdown>
      <LogoutDialog open={askOpen} count={uploading} onStay={stay} onConfirm={cancelUploads} />
    </>
  );
}

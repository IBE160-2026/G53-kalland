"use client";

import { useId } from "react";
import NextLink from "next/link";
import { Avatar, Button, Dropdown } from "@digdir/designsystemet-react";
import { logOut } from "@/app/_components/actions";

// Avatar and first name; the menu holds Settings for staff (Story 6.3) and Log out (Action log comes later).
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
  return (
    <>
      <Button className="account-trigger" variant="tertiary" data-size="sm" popoverTarget={menuId}>
        <Avatar aria-hidden="true" data-size="xs">
          {firstName.charAt(0).toUpperCase()}
        </Avatar>
        <span className="account-name">{firstName}</span>
      </Button>
      <Dropdown id={menuId} data-size="sm" placement="bottom-end">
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
              <Dropdown.Button type="submit">{logoutLabel}</Dropdown.Button>
            </form>
          </Dropdown.Item>
        </Dropdown.List>
      </Dropdown>
    </>
  );
}

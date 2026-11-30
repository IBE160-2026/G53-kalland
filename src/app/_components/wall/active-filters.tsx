"use client";

import NextLink from "next/link";
import { useTranslations } from "next-intl";
import { Chip } from "@digdir/designsystemet-react";

// One active search or filter on the toolbar, with the address that clears it alone.
export type ActiveFilterChip = { key: string; label: string; href: string };

// The active search and filters as removable chips (UX-DR-11), on a wall's toolbar or above the no-match
// state, in the Library and the client lists. Each is a link, so leaving unsaved edits in the Library's
// Details panel asks first.
export function ActiveFilters({ chips }: { chips: ActiveFilterChip[] }) {
  const t = useTranslations("wall");
  return (
    <ul className="filter-chips active-filters" aria-label={t("activeFilters")}>
      {chips.map((chip) => (
        <li key={chip.key}>
          <Chip.Removable asChild aria-label={t("removeFilter", { label: chip.label })}>
            <NextLink href={chip.href} scroll={false}>
              {chip.label}
            </NextLink>
          </Chip.Removable>
        </li>
      ))}
    </ul>
  );
}

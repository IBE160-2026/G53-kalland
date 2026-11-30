"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Search } from "@digdir/designsystemet-react";

// Header search: a plain GET to its surface (`/library?q=…`, `/find-images?q=…`). On that surface the box
// shows the current search, and the params in `keep` (the Library's filters) go along as hidden fields, so
// a new search keeps them and starts on page 1.
export function HeaderSearch({ action, label, keep = [] }: { action: string; label: string; keep?: readonly string[] }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const onTarget = pathname === action;
  const q = onTarget ? (searchParams.get("q") ?? "") : "";
  const hidden = onTarget ? keep.flatMap((name) => searchParams.getAll(name).map((value) => ({ name, value }))) : [];
  return (
    // Keyed by the search, so the box follows it when the URL changes without a reload.
    <form key={q} className="header-search" role="search" action={action} method="get">
      <Search data-size="sm">
        <Search.Input name="q" aria-label={label} placeholder={label} defaultValue={q} />
        <Search.Clear />
      </Search>
      {hidden.map(({ name, value }, i) => (
        <input key={`${name}-${i}`} type="hidden" name={name} value={value} />
      ))}
    </form>
  );
}

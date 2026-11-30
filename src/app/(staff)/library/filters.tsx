"use client";

import { useId, useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Chip, Field, Input, Label, Select } from "@digdir/designsystemet-react";
import type { LibraryFilters, LibraryQuery } from "@/modules/images";
import { LIBRARY_LEAVE_EVENT, libraryHref } from "./library-href";

type ListKey = "status" | "processing" | "visibility" | "price";

// One checkbox-chip group; the page passes the values in display order with their labels.
export type FilterGroup = { key: ListKey; legend: string; options: { value: string; label: string }[] };

export type FilterClient = { id: string; name: string };

// The Library filters (FR-27, UX-DR-11): checkbox chips for status, processing, visibility and price, a
// client select and a date-taken range. Each change applies at once (no Apply button): it replaces the
// URL with the new filters, keeping the search, back on page 1 and with no image selected. The chips
// show the change before the page has loaded.
export function FilterSidebar({ query, groups, clients }: { query: LibraryQuery; groups: FilterGroup[]; clients: FilterClient[] }) {
  const t = useTranslations("library.filter");
  const id = useId();
  const router = useRouter();
  const [shown, setShown] = useOptimistic(query);
  const [, startTransition] = useTransition();
  const filters = shown.filters;

  function apply(next: LibraryFilters) {
    const nextQuery = { q: shown.q, filters: next };
    const href = libraryHref(nextQuery);
    // Unsaved edits in the Details panel cancel this and open its Unsaved-changes dialog instead.
    if (!window.dispatchEvent(new CustomEvent(LIBRARY_LEAVE_EVENT, { detail: { href }, cancelable: true }))) return;
    startTransition(() => {
      setShown(nextQuery);
      router.replace(href, { scroll: false });
    });
  }

  function toggle(group: FilterGroup, value: string, checked: boolean) {
    const current: string[] = filters[group.key];
    const values = group.options.map((option) => option.value).filter((v) => (v === value ? checked : current.includes(v)));
    apply({ ...filters, [group.key]: values } as LibraryFilters);
  }

  function setOne(key: "client" | "from" | "to", value: string) {
    if ((filters[key] ?? "") === value) return;
    // A date input reports years like 0002 while staff type; wait for a full one (clearing still applies).
    if (key !== "client" && value && !/^[1-9]\d{3}-/.test(value)) return;
    const next: LibraryFilters = { ...filters };
    if (value) next[key] = value;
    else delete next[key];
    apply(next);
  }

  return (
    <div className="filter-groups">
      {groups.map((group) => (
        <fieldset key={group.key} className="filter-group">
          <legend className="filter-legend">{group.legend}</legend>
          <div className="filter-chips">
            {group.options.map((option) => (
              <Chip.Checkbox
                key={option.value}
                data-size="sm"
                name={group.key}
                value={option.value}
                checked={(filters[group.key] as string[]).includes(option.value)}
                onChange={(event) => toggle(group, option.value, event.target.checked)}
              >
                {option.label}
              </Chip.Checkbox>
            ))}
          </div>
        </fieldset>
      ))}
      <Field className="filter-group">
        <Label className="filter-legend">{t("client")}</Label>
        <Select data-size="sm" value={filters.client ?? ""} onChange={(event) => setOne("client", event.target.value)}>
          <Select.Option value="">{t("anyClient")}</Select.Option>
          {clients.map((client) => (
            <Select.Option key={client.id} value={client.id}>
              {client.name}
            </Select.Option>
          ))}
        </Select>
      </Field>
      <fieldset className="filter-group">
        <legend className="filter-legend">{t("dateTaken")}</legend>
        <div className="filter-dates">
          <Field>
            <Label htmlFor={`${id}-from`}>{t("from")}</Label>
            <Input
              id={`${id}-from`}
              type="date"
              data-size="sm"
              value={filters.from ?? ""}
              max={filters.to}
              onChange={(event) => setOne("from", event.target.value)}
            />
          </Field>
          <Field>
            <Label htmlFor={`${id}-to`}>{t("to")}</Label>
            <Input
              id={`${id}-to`}
              type="date"
              data-size="sm"
              value={filters.to ?? ""}
              min={filters.from}
              onChange={(event) => setOne("to", event.target.value)}
            />
          </Field>
        </div>
      </fieldset>
    </div>
  );
}

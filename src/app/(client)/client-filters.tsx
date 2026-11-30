"use client";

import { useId, useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Chip, Field, Input, Label } from "@digdir/designsystemet-react";
import type { ClientFilters, ClientQuery } from "@/modules/access";
import { clientHref, type ClientWallBase } from "./client-href";

const PRICES = ["free", "paid"] as const;

// The client filters (FR-29, UX-DR-8, UX-DR-39): "Only my images" (Find images only), price chips and a
// date-taken range. Each change applies at once (no Apply button): it replaces the URL with the new
// filters, keeping the search, back on page 1 and with no image selected. The chips show the change
// before the page has loaded.
export function ClientFilterSidebar({ base, query, showOwn }: { base: ClientWallBase; query: ClientQuery; showOwn: boolean }) {
  const t = useTranslations("client.filter");
  const id = useId();
  const router = useRouter();
  const [shown, setShown] = useOptimistic(query);
  const [, startTransition] = useTransition();
  const filters = shown.filters;

  function apply(next: ClientFilters) {
    const nextQuery = { q: shown.q, filters: next };
    startTransition(() => {
      setShown(nextQuery);
      router.replace(clientHref(base, nextQuery), { scroll: false });
    });
  }

  function togglePrice(value: (typeof PRICES)[number], checked: boolean) {
    apply({ ...filters, price: PRICES.filter((p) => (p === value ? checked : filters.price.includes(p))) });
  }

  function setDay(key: "from" | "to", value: string, badInput: boolean) {
    // A date being edited segment by segment reports "" with badInput; only a real clear removes the filter.
    if (!value && badInput) return;
    if ((filters[key] ?? "") === value) return;
    // A date input reports years like 0002 while the contact types; wait for a full one (clearing still applies).
    if (value && !/^[1-9]\d{3}-/.test(value)) return;
    const next: ClientFilters = { ...filters };
    if (value) next[key] = value;
    else delete next[key];
    apply(next);
  }

  return (
    <div className="filter-groups">
      {showOwn && (
        <div className="filter-group filter-chips">
          <Chip.Checkbox data-size="sm" name="own" value="1" checked={filters.own} onChange={(event) => apply({ ...filters, own: event.target.checked })}>
            {t("onlyMine")}
          </Chip.Checkbox>
        </div>
      )}
      <fieldset className="filter-group">
        <legend className="filter-legend">{t("price")}</legend>
        <div className="filter-chips">
          {PRICES.map((value) => (
            <Chip.Checkbox
              key={value}
              data-size="sm"
              name="price"
              value={value}
              checked={filters.price.includes(value)}
              onChange={(event) => togglePrice(value, event.target.checked)}
            >
              {t(value)}
            </Chip.Checkbox>
          ))}
        </div>
      </fieldset>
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
              onChange={(event) => setDay("from", event.target.value, event.target.validity.badInput)}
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
              onChange={(event) => setDay("to", event.target.value, event.target.validity.badInput)}
            />
          </Field>
        </div>
      </fieldset>
    </div>
  );
}

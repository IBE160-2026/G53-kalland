"use client";

import { useId, useOptimistic, useTransition } from "react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Field, Input, Label, Link, Select, Switch, ValidationMessage } from "@digdir/designsystemet-react";
import type { LicenceLogFilters } from "@/modules/licences";
import { licencesHref } from "./licences-href";

export type FilterClient = { id: string; name: string };

// The Licences filters (FR-41, UX-DR-42): a client select, a date range and Paid only, in a row above the
// table. Each change applies at once (no Apply button): it replaces the URL with the new filters, back on
// page 1. The controls show the change before the page has loaded. A start after the end is kept in the
// URL but not applied, and To says so.
export function LicenceFilters({ filters, clients }: { filters: LicenceLogFilters; clients: FilterClient[] }) {
  const t = useTranslations("licences");
  const id = useId();
  const router = useRouter();
  const [shown, setShown] = useOptimistic(filters);
  const [, startTransition] = useTransition();
  const filtering = shown.client !== undefined || shown.from !== undefined || shown.to !== undefined || shown.paid;
  const errorId = `${id}-to-error`;

  function apply(next: LicenceLogFilters) {
    const withRange = { ...next, rangeInverted: next.from !== undefined && next.to !== undefined && next.from > next.to };
    startTransition(() => {
      setShown(withRange);
      router.replace(licencesHref(withRange), { scroll: false });
    });
  }

  function setOne(key: "client" | "from" | "to", value: string) {
    if ((shown[key] ?? "") === value) return;
    // A date input reports years like 0002 while staff type; wait for a full one (clearing still applies).
    if (key !== "client" && value && !/^[1-9]\d{3}-/.test(value)) return;
    const next: LicenceLogFilters = { ...shown };
    if (value) next[key] = value;
    else delete next[key];
    apply(next);
  }

  return (
    <form role="search" aria-label={t("filter.label")} className="licence-filters" onSubmit={(event) => event.preventDefault()}>
      <Field className="licence-filter">
        <Label htmlFor={`${id}-client`}>{t("filter.client")}</Label>
        <Select id={`${id}-client`} data-size="sm" value={shown.client ?? ""} onChange={(event) => setOne("client", event.target.value)}>
          <Select.Option value="">{t("filter.allClients")}</Select.Option>
          {clients.map((client) => (
            <Select.Option key={client.id} value={client.id}>
              {client.name}
            </Select.Option>
          ))}
        </Select>
      </Field>
      <Field className="licence-filter">
        <Label htmlFor={`${id}-from`}>{t("filter.from")}</Label>
        <Input id={`${id}-from`} type="date" data-size="sm" value={shown.from ?? ""} onChange={(event) => setOne("from", event.target.value)} />
      </Field>
      <Field className="licence-filter">
        <Label htmlFor={`${id}-to`}>{t("filter.to")}</Label>
        <Input
          id={`${id}-to`}
          type="date"
          data-size="sm"
          value={shown.to ?? ""}
          onChange={(event) => setOne("to", event.target.value)}
          {...(shown.rangeInverted ? { "aria-invalid": true as const, "aria-describedby": errorId } : {})}
        />
        {shown.rangeInverted && <ValidationMessage id={errorId}>{t("filter.rangeInverted")}</ValidationMessage>}
      </Field>
      <div className="licence-filter-switch">
        <Switch label={t("filter.paidOnly")} checked={shown.paid} onChange={(event) => apply({ ...shown, paid: event.target.checked })} data-size="sm" />
      </div>
      {filtering && (
        <Link asChild className="licence-filters-clear">
          <NextLink href="/licences">{t("clearFilters")}</NextLink>
        </Link>
      )}
    </form>
  );
}

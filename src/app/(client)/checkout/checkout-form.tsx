"use client";

import { startTransition, useActionState, useId, useState, type FormEvent } from "react";
import NextLink from "next/link";
import { useTranslations } from "next-intl";
import { Alert, Button, Checkbox, Link, Paragraph } from "@digdir/designsystemet-react";
import { LicenceTermsDialog } from "../find-images/licence-terms-dialog";
import { checkOutAction, type CheckoutState } from "./actions";

// One cart line as the page read it: the title and price the contact saw.
export type CheckoutLine = { id: string; title: string; licenceName: string; priceLabel: string };

// The checkout (UX-DR-37): the cart's lines and total, the licence terms, the terms checkbox and Check out,
// which stays disabled with the reason next to it until the box is ticked (UX-DR-45). If anything in the
// cart changed, the NFR-7 message of each changed line shows above the updated lines (the action has
// already dropped or repriced them) and the contact confirms again. A cart left empty shows the empty state.
// While a submit runs the button is disabled, and the server records at most one licence per image however
// often the form is sent (S5).
export function CheckoutForm({
  lines,
  totalLabel,
  terms,
}: {
  lines: CheckoutLine[];
  totalLabel: string;
  terms: { name: string; text: string } | null;
}) {
  const t = useTranslations();
  const [state, formAction, pending] = useActionState<CheckoutState, FormData>(checkOutAction, {});
  const [accepted, setAccepted] = useState(false);
  const reasonId = useId();

  // Submitted from onSubmit rather than the form's action prop, so React does not reset the form after a
  // change: the ticked terms box stays as it is for the confirmation.
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  const alerts = (
    <>
      {state.messages?.map((message, index) => (
        <Alert key={index} role="alert" data-color="warning" data-size="sm">
          {t(message.key, message.values)}
        </Alert>
      ))}
      {state.error && (
        <Alert role="alert" data-color="danger" data-size="sm">
          {t(state.error)}
        </Alert>
      )}
    </>
  );

  if (lines.length === 0) {
    return (
      <div className="checkout">
        {alerts}
        {/* The empty state's markup (EmptyState lives with the server-only shell). */}
        <div className="empty-state">
          <p>{t("cart.empty")}</p>
          <Link asChild>
            <NextLink href="/find-images">{t("cart.findImages")}</NextLink>
          </Link>
        </div>
      </div>
    );
  }

  const priceChanged = state.messages?.some((message) => message.key === "checkout.priceChanged") ?? false;

  return (
    <form className="checkout" onSubmit={submit}>
      {alerts}
      <ul className="checkout-lines" aria-label={t("checkout.lines")}>
        {lines.map((line) => (
          <li key={line.id} className="checkout-line">
            <span className="checkout-line-title">{line.title}</span>
            <span className="checkout-line-licence">{line.licenceName}</span>
            <span className="price price-lg">{line.priceLabel}</span>
          </li>
        ))}
      </ul>
      <p className="checkout-total">
        <span>{t("cart.total")}</span> <span className="price price-lg">{totalLabel}</span>
      </p>
      {terms && <LicenceTermsDialog name={terms.name} text={terms.text} />}
      <Paragraph data-size="sm" className="muted">
        {t("checkout.noPayment")} {t("checkout.recheck")}
      </Paragraph>
      <Checkbox
        name="terms"
        value="accepted"
        label={t("checkout.acceptTerms")}
        checked={accepted}
        onChange={(event) => setAccepted(event.target.checked)}
      />
      <div className="checkout-actions">
        <Button type="submit" disabled={!accepted || pending} loading={pending} aria-describedby={accepted ? undefined : reasonId}>
          {priceChanged ? t("checkout.confirmNewPrice") : t("checkout.submit")}
        </Button>
        {!accepted && (
          <p id={reasonId} className="checkout-reason">
            {t("checkout.termsRequired")}
          </p>
        )}
        <Link asChild>
          <NextLink href="/cart">{t("checkout.backToCart")}</NextLink>
        </Link>
      </div>
    </form>
  );
}

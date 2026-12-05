"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Alert, Button } from "@digdir/designsystemet-react";
import { CartIcon } from "@/app/_components/shell/icons";
import type { FormState } from "@/modules/shared/errors";
import { addToCartAction, removeFromCartAction } from "./actions";

// Runs a cart action and keeps its error message, if any, for the alert under the button.
function useCartAction(action: (imageId: string) => Promise<FormState>, imageId: string) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run() {
    setError(null);
    startTransition(async () => {
      const result = await action(imageId);
      setError(result.error ?? null);
    });
  }
  return { pending, error, run };
}

// "Add to cart" in the panel of a buyable image (UX-DR-34). The action reloads the layout's data, so the
// panel then shows "In cart", and the badge and tile update.
export function AddToCartButton({ imageId }: { imageId: string }) {
  const t = useTranslations();
  const { pending, error, run } = useCartAction(addToCartAction, imageId);
  return (
    <>
      <Button data-size="sm" onClick={run} loading={pending} disabled={pending}>
        {!pending && <CartIcon />}
        {t("cart.add")}
      </Button>
      {error && (
        <Alert role="alert" data-color="danger" data-size="sm">
          {t(error)}
        </Alert>
      )}
    </>
  );
}

// "Remove" on a cart line; its accessible name says which image.
export function RemoveFromCartButton({ imageId, title }: { imageId: string; title: string }) {
  const t = useTranslations();
  const { pending, error, run } = useCartAction(removeFromCartAction, imageId);
  return (
    <>
      <Button variant="tertiary" data-size="sm" onClick={run} loading={pending} disabled={pending} aria-label={t("cart.removeLabel", { title })}>
        {t("cart.remove")}
      </Button>
      {error && (
        <Alert role="alert" data-color="danger" data-size="sm" className="cart-line-error">
          {t(error)}
        </Alert>
      )}
    </>
  );
}

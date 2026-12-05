import { Heading } from "@digdir/designsystemet-react";
import { getTranslations } from "next-intl/server";
import { PageMain } from "@/app/_components/shell/shell";
import { getDb } from "@/db/client";
import { requireContact } from "@/modules/auth";
import { cartTotal, currentLicenceText, currentLicenceType, formatPrice, listCart } from "@/modules/licences";
import { CheckoutForm } from "./checkout-form";

// The checkout (`/checkout`, FR-32, UX-DR-37): the contact's cart lines as they saw them, the licence terms
// and the terms checkbox. The form also shows an empty cart, so the messages of a checkout that removed
// every line stay on screen.
export default async function CheckoutPage() {
  const actor = await requireContact();
  const t = await getTranslations("checkout");
  const db = getDb();
  const [lines, type] = await Promise.all([listCart(actor), currentLicenceType(db)]);
  const text = type ? await currentLicenceText(db, type.id) : null;

  return (
    <PageMain>
      <Heading level={1} className="page-title">
        {t("title")}
      </Heading>
      <CheckoutForm
        lines={lines.map((line) => ({
          id: line.id,
          title: line.title,
          licenceName: line.licenceTypeName,
          priceLabel: formatPrice(line.priceMinor, line.currency),
        }))}
        totalLabel={cartTotal(lines)}
        terms={type && text ? { name: type.name, text: text.body } : null}
      />
    </PageMain>
  );
}

import { Button, Heading, Link } from "@digdir/designsystemet-react";
import NextLink from "next/link";
import { getTranslations } from "next-intl/server";
import { EmptyState, PageMain } from "@/app/_components/shell/shell";
import { requireContact } from "@/modules/auth";
import { cartTotal, formatPrice, listCart } from "@/modules/licences";
import { RemoveFromCartButton } from "./add-to-cart-button";

// The contact's cart (FR-31, UX-DR-36): the lines as the contact saw them, each with Remove, and the
// summary with the number of images, the licence, the total ex VAT and "Go to checkout". An empty cart
// shows the empty state with a link to Find images and no checkout. Only the contact's own lines (AD-5).
export default async function CartPage() {
  const actor = await requireContact();
  const t = await getTranslations("cart");
  const lines = await listCart(actor);
  const licenceNames = [...new Set(lines.map((line) => line.licenceTypeName))].join(", ");

  return (
    <PageMain>
      <Heading level={1} className="page-title">
        {t("title")}
      </Heading>
      {lines.length === 0 ? (
        <EmptyState
          text={t("empty")}
          action={
            <Link asChild>
              <NextLink href="/find-images">{t("findImages")}</NextLink>
            </Link>
          }
        />
      ) : (
        <div className="checkout cart">
          <ul className="checkout-lines" aria-label={t("lines")}>
            {lines.map((line) => (
              <li key={line.id} className="checkout-line cart-line">
                <span className="checkout-line-title">{line.title}</span>
                <span className="checkout-line-licence">{line.licenceTypeName}</span>
                <span className="price price-lg">{formatPrice(line.priceMinor, line.currency)}</span>
                <span className="cart-line-action">
                  <RemoveFromCartButton imageId={line.imageId} title={line.title} />
                </span>
              </li>
            ))}
          </ul>
          <section className="cart-summary" aria-labelledby="cart-summary-title">
            <h2 id="cart-summary-title" className="section-title">
              {t("summary")}
            </h2>
            <dl className="key-values">
              <dt>{t("images")}</dt>
              <dd>{lines.length}</dd>
              <dt>{t("licence")}</dt>
              <dd>{licenceNames}</dd>
              <dt>{t("total")}</dt>
              <dd className="price">{cartTotal(lines)}</dd>
            </dl>
            <Button asChild data-size="sm">
              <NextLink href="/checkout">{t("goToCheckout")}</NextLink>
            </Button>
          </section>
        </div>
      )}
    </PageMain>
  );
}

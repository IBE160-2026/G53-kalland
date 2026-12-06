import Link from "next/link";
import { Badge, Button } from "@digdir/designsystemet-react";
import { getTranslations } from "next-intl/server";
import { getClient, getUser } from "@/modules/accounts";
import type { Actor } from "@/modules/auth";
import { cartCount } from "@/modules/licences";
import { AccountMenu } from "./account-menu";
import { HeaderSearch } from "./header-search";
import { CartIcon } from "./icons";
import { MainNav } from "./main-nav";
import { landingPath, searchKeep, searchTarget, tabs, type Surface } from "./nav";
import { SidebarToggle } from "./sidebar";

// Display only: the layout passes the Actor its guard returned; pages still run their own guard (AD-5).
// A contact also gets the Cart link with the number of lines in their cart (UX-DR-36).
export async function TopBar({ actor }: { actor: Actor }) {
  const surface: Surface = actor.role === "staff" ? "staff" : "client";
  const [user, client, inCart, t] = await Promise.all([
    getUser(actor.userId),
    actor.role === "contact" ? getClient(actor.clientId) : null,
    actor.role === "contact" ? cartCount(actor) : null,
    getTranslations(),
  ]);
  const firstName = user.name.split(/\s+/)[0];

  return (
    <header className="top-bar">
      <SidebarToggle />
      {client ? (
        <Link className="wordmark client-name" href={landingPath.client}>
          <span>{client.name}</span>
          <small>{t("shell.imagePortal")}</small>
        </Link>
      ) : (
        <Link className="wordmark" href={landingPath.staff}>
          <span className="wordmark-mark" aria-hidden="true" />
          {t("app.name")}
        </Link>
      )}
      <MainNav
        label={t("shell.mainNav")}
        items={tabs[surface].map((tab) => ({ href: tab.href, label: t(`nav.${tab.labelKey}`) }))}
      />
      {/* A new search on the Library or Find images keeps its filters. */}
      <HeaderSearch action={searchTarget[surface]} label={t(`search.${surface}`)} keep={searchKeep[surface]} />
      <div className="top-bar-end">
        {inCart !== null && (
          <Button asChild variant="secondary" data-size="sm" className="cart-link">
            <Link href="/cart" aria-label={t("cart.linkLabel", { n: inCart })}>
              <CartIcon />
              <span className="cart-link-label">{t("cart.link")}</span>
              {inCart > 0 && <Badge count={inCart} maxCount={99} />}
            </Link>
          </Button>
        )}
        <AccountMenu
          firstName={firstName}
          logoutLabel={t("session.logout")}
          settingsLabel={surface === "staff" ? t("settings.title") : undefined}
        />
      </div>
    </header>
  );
}

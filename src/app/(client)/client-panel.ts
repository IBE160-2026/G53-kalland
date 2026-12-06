import type { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import type { ClientImage } from "@/modules/access";
import type { Actor } from "@/modules/auth";
import { cartTotal, currentLicenceText, currentLicenceType, formatPrice, getActiveImageLicence, type CartLine } from "@/modules/licences";
import { altFor } from "@/modules/images";
import type { PanelLicence } from "./find-images/client-details-panel";
import type { ClientTile } from "./find-images/client-wall";

// What the client walls and the Overview share: the tiles and the selected image's licence in the panel.

type Translate = Awaited<ReturnType<typeof getTranslations>>;

// A client tile from the ClientImage and the contact's cart, with the price already formatted ("90 USD" or
// "Free").
export function clientTile(image: ClientImage, inCart: Set<string>, free: string): ClientTile {
  return {
    id: image.id,
    title: image.title,
    alt: altFor(image),
    width: image.width,
    height: image.height,
    own: image.own,
    inCart: inCart.has(image.id),
    priceLabel: image.price === "free" ? free : formatPrice(image.price.priceMinor, image.price.currency),
  };
}

const licenceDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });

// What the panel offers for the selected image, by its access layout (UX-DR-34): the licence option of a
// buyable image with the contact's cart, the licence card of an own image (the client's active licence, or
// "Made for you" for an own image with no licence, A4), or the free card of a public free image (A1). Name
// and terms of a free or buyable image are the current licence type's, the same type access prices paid
// images by; an own image's come from the client's licence. Nothing comes from the request.
export async function panelLicence(t: Translate, actor: Actor, image: ClientImage, cart: CartLine[]): Promise<PanelLicence> {
  const db = getDb();
  const type = await currentLicenceType(db);
  const free = t("findImages.free");
  if (image.own) {
    const held = await getActiveImageLicence(actor, image.id);
    if (held) {
      return {
        kind: "own",
        name: held.licenceTypeName,
        priceLabel: held.priceMinor === 0 ? free : formatPrice(held.priceMinor, held.currency),
        line: t("findImages.licence.licensedOn", { date: licenceDate.format(held.createdAt) }),
        text: held.text,
        grantsOnDownload: false,
      };
    }
  }
  const text = type ? ((await currentLicenceText(db, type.id))?.body ?? null) : null;
  // Own with no licence (A4): its first download records a free licence under the current terms (Story 5.3).
  if (image.own) {
    return { kind: "own", name: type?.name ?? "", priceLabel: free, line: t("findImages.licence.madeFor"), text, grantsOnDownload: true };
  }
  if (image.price === "free") return { kind: "free", name: type?.name ?? "", priceLabel: free, text };
  return {
    kind: "buyable",
    name: type?.name ?? "",
    priceLabel: formatPrice(image.price.priceMinor, image.price.currency),
    text,
    cart: { inCart: cart.some((line) => line.imageId === image.id), count: cart.length, totalLabel: cartTotal(cart) },
  };
}

import { getDb } from "@/db/client";
import { listActiveClients } from "@/modules/accounts";
import { latestSuccessfulRun } from "@/modules/ai";
import type { Actor } from "@/modules/auth";
import { getDraftFields, getLibraryImage, type DraftFields, type LibraryImage } from "@/modules/images";
import { activeLicenceCount, currentLicenceType, formatPrice } from "@/modules/licences";

export type ImageDetails = {
  image: LibraryImage;
  fields: DraftFields;
  latestRun: { provider: string; promptVersion: string } | null;
  activeClients: { id: string; name: string }[];
  activeLicences: number;
  paidPrice: string | null;
};

// The current licence type's price as "{n} USD", or null when there is none.
export async function loadPaidPrice(): Promise<string | null> {
  const licenceType = await currentLicenceType(getDb());
  return licenceType ? formatPrice(licenceType.priceMinor, licenceType.currency) : null;
}

// Everything the Library Details panel shows for one image, for the Library's selected image and the
// image page (/library/<id>, Story 4.3); null for an unknown id. `id` is already a valid UUID.
export async function loadImageDetails(actor: Actor, id: string): Promise<ImageDetails | null> {
  const [image, fields, latestRun] = await Promise.all([getLibraryImage(actor, id), getDraftFields(actor, id), latestSuccessfulRun(actor, id)]);
  // The panel needs both reads; an image deleted between them counts as unknown.
  if (!image || !fields) return null;
  const [activeClients, activeLicences, paidPrice] = await Promise.all([
    listActiveClients(),
    // For the consequence line when staff change a licensed image's visibility or price (FR-24).
    activeLicenceCount(actor, image.id),
    loadPaidPrice(),
  ]);
  return { image, fields, latestRun, activeClients, activeLicences, paidPrice };
}

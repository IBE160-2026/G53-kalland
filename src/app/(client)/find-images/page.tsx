import { requireContact } from "@/modules/auth";
import { ClientBrowse } from "../client-browse";

// Find images (FR-28, FR-29, FR-30): every image the contact's client may see, with search, the filters
// (Only my images, Price, Date taken) and the client Details panel of the selected image.
export default async function FindImagesPage({ searchParams }: PageProps<"/find-images">) {
  const actor = await requireContact();
  return <ClientBrowse actor={actor} base="/find-images" params={await searchParams} />;
}

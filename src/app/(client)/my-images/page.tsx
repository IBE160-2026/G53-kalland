import { requireContact } from "@/modules/auth";
import { ClientBrowse } from "../client-browse";

// My images (FR-28, UX-DR-39): the client's own images, in the same layout as Find images, with the Price
// and Date taken filters. It keeps a `q` already in the URL; the header search goes to Find images. With no
// own images it says so and links to Find images.
export default async function MyImagesPage({ searchParams }: PageProps<"/my-images">) {
  const actor = await requireContact();
  return <ClientBrowse actor={actor} base="/my-images" params={await searchParams} />;
}

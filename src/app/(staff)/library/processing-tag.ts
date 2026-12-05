import type { LibraryItem } from "@/modules/images";

// The processing tag a Library tile and Details panel show next to the lifecycle tag (UX-DR-14), or null.
// Ready needs no tag. A failed generation is only news while the image is a draft: once it has been
// published, staff have filled in its fields, it counts as ready (UX decision i) and can never be retried
// (AD-8), so it shows its lifecycle tag only. A draft that was never published keeps its Failed tag.
export function processingTag(image: Pick<LibraryItem, "processingState" | "publishedAt">): LibraryItem["processingState"] | null {
  if (image.processingState === "ready") return null;
  if (image.processingState === "failed" && image.publishedAt !== null) return null;
  return image.processingState;
}

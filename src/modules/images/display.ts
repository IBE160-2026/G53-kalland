import messages from "../../../messages/en.json";

// The one title fallback for every list and page (Conventions: Display). Image text is untrusted and is
// only ever rendered as escaped React text.
export function displayTitle(title: string | null | undefined): string {
  const trimmed = title?.trim();
  return trimmed ? trimmed : messages.library.untitled;
}

// The one alt attribute for an image (NFR-5a): its alt text, else its title, else "Untitled image".
// Never empty: no image is presented as decorative.
export function altFor(image: { altText: string | null | undefined; title: string | null | undefined }): string {
  const alt = image.altText?.trim();
  return alt ? alt : displayTitle(image.title);
}

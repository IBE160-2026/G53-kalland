// Whether a confirmation row offers its own Download, by the Licences tab's rule: an active licence and an
// image the client can see. A revoked licence's image is otherwise one the single download may refuse.
export function downloadable(licence: { imageId: string; revoked: boolean }, visible: Set<string>): boolean {
  return !licence.revoked && visible.has(licence.imageId);
}

// The images the checkout confirmation offers as one ZIP: the downloadable rows' images. De-duplicated, in
// licence order.
export function zipSelection(licences: { imageId: string; revoked: boolean }[], visible: Set<string>): string[] {
  const selected = licences.filter((licence) => downloadable(licence, visible));
  return [...new Set(selected.map((licence) => licence.imageId))];
}

// The images the checkout confirmation offers as one ZIP, by the Licences tab's rule: active licence and an
// image the client can see. De-duplicated, in licence order.
export function zipSelection(licences: { imageId: string; revoked: boolean }[], visible: Set<string>): string[] {
  const selected = licences.filter((licence) => !licence.revoked && visible.has(licence.imageId));
  return [...new Set(selected.map((licence) => licence.imageId))];
}

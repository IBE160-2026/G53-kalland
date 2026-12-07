// The Licences tab's ZIP selection (Story 5.8), kept apart from the form so it can be tested without a browser.

// The ticked `image` checkboxes of the form, de-duplicated, in form order.
export function tickedImageIds(data: FormData): string[] {
  return [...new Set(data.getAll("image").map(String))];
}

// Why a selection of `count` images cannot be one ZIP: fewer than two, or more than `max`, the most the
// route accepts. Null when it can.
export function zipSelectionBlock(count: number, max: number): "tooFew" | "tooMany" | null {
  if (count < 2) return "tooFew";
  if (count > max) return "tooMany";
  return null;
}

// The `licenceHistory` message shown next to the disabled button for each block.
export const ZIP_BLOCK_REASON = { tooFew: "zipReason", tooMany: "zipTooMany" } as const;

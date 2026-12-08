import { describe, expect, it } from "vitest";
import messages from "../messages/en.json";

// The fixed messages of NFR-7, word for word from the PRD's table, with its italic placeholders as
// next-intl's {placeholders}. "Image or batch locked" is not here: it was cut with Story 3.13, and
// errors.locked stays as it is (Story 7.1). Each is also asserted on a real route in tests/e2e,
// read from en.json through tests/e2e/messages.ts.
const PRD_MESSAGES: [situation: string, actual: string, prd: string][] = [
  ["Wrong email or password (FR-5)", messages.login.incorrect, "Incorrect email or password. Contact the agency to set up a new password."],
  ["Setup link expired or used (FR-4, S8)", messages.login.expired, "Link expired. Contact the agency for a new one."],
  ["Deactivated user, or contact of an inactive client (FR-5, S1, S2)", messages.login.inactive, "Your account is not active. Contact the agency."],
  ["File rejected: not an image (FR-8)", messages.upload.rejected.notImage, "{name} was not uploaded: it is not a JPEG or PNG image."],
  ["File rejected: too large (FR-8)", messages.upload.rejected.tooLarge, "{name} was not uploaded: it is larger than 50 MB."],
  ["File rejected: too many pixels (FR-8, D-137)", messages.upload.rejected.tooManyPixels, "{name} was not uploaded: it is larger than 100 megapixels."],
  ["File rejected: damaged (FR-8)", messages.upload.rejected.damaged, "{name} was not uploaded: the file is damaged."],
  ["Identical file (FR-10a)", messages.upload.rejected.duplicate, "{name} is already in the library."],
  ["AI failure (FR-16a)", messages.upload.failure.message, "Metadata could not be generated: {reason}. Fill in the fields yourself or try again."],
  ["Failed save (FR-17)", messages.errors.saveFailed, "Your change was not saved. Try again."],
  ["Cart line removed at checkout (FR-32)", messages.checkout.removed, "{title} was removed from your cart: it is no longer available."],
  ["Price changed at checkout (FR-32)", messages.checkout.priceChanged, "The price of {title} has changed from {oldPrice} to {newPrice} USD. Confirm to continue."],
];

describe("NFR-7 fixed messages", () => {
  it.each(PRD_MESSAGES)("%s matches the PRD word for word", (_situation, actual, prd) => {
    expect(actual).toBe(prd);
  });
});

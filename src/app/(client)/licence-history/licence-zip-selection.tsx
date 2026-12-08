"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ZipDownloadButton } from "../find-images/zip-download-button";
import { tickedImageIds, ZIP_BLOCK_REASON, zipSelectionBlock } from "./zip-selection";

// The Licences tab's ZIP of selected own images (Story 5.8, FR-37): a form around the licence table that
// counts the ticked `image` checkboxes the table renders, and "Download n selected as ZIP" above it. The
// button stays disabled, with its reason shown, until two images are ticked, and again above the ZIP
// route's limit, `maxImages` (DW-6), which the page passes down. Never submitted: the button fetches the
// ZIP itself. The checkboxes have `autocomplete="off"`, so the browser does not restore ticks when Back
// reloads the page (DW-18). A back/forward cache restore keeps the DOM and this state together.
export function LicenceZipSelection({ maxImages, children }: { maxImages: number; children: ReactNode }) {
  const t = useTranslations("licenceHistory");
  const form = useRef<HTMLFormElement>(null);
  const [imageIds, setImageIds] = useState<string[]>([]);

  function update() {
    if (form.current) setImageIds(tickedImageIds(new FormData(form.current)));
  }

  // A box ticked before hydration fires no change event React sees, so the form is read once on mount as
  // well. That state lives in the DOM, which React cannot know at render time.
  useEffect(update, []);

  const block = zipSelectionBlock(imageIds.length, maxImages);
  const disabledReason = block ? t(ZIP_BLOCK_REASON[block], { max: maxImages }) : undefined;

  return (
    <form ref={form} className="licence-zip" onChange={update} onSubmit={(event) => event.preventDefault()}>
      <ZipDownloadButton imageIds={imageIds} label={t("zipSelected", { count: imageIds.length })} disabledReason={disabledReason} />
      {children}
    </form>
  );
}

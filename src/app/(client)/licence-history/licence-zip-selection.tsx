"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { MAX_ZIP_IMAGES } from "../find-images/client-download";
import { ZipDownloadButton } from "../find-images/zip-download-button";
import { tickedImageIds, ZIP_BLOCK_REASON, zipSelectionBlock } from "./zip-selection";

// The Licences tab's ZIP of selected own images (Story 5.8, FR-37): a form around the licence table that
// counts the ticked `image` checkboxes the table renders, and "Download n selected as ZIP" above it. The
// button stays disabled, with its reason shown, until two images are ticked, and again above the ZIP
// route's limit (DW-6). Never submitted: the button fetches the ZIP itself.
export function LicenceZipSelection({ children }: { children: ReactNode }) {
  const t = useTranslations("licenceHistory");
  const form = useRef<HTMLFormElement>(null);
  const [imageIds, setImageIds] = useState<string[]>([]);

  function update() {
    if (form.current) setImageIds(tickedImageIds(new FormData(form.current)));
  }

  // The browser may restore ticked boxes after Back without any change event (DW-7), so the form is read
  // once on mount as well. That state lives in the DOM, which React cannot know at render time.
  useEffect(update, []);

  const block = zipSelectionBlock(imageIds.length);
  const disabledReason = block ? t(ZIP_BLOCK_REASON[block], { max: MAX_ZIP_IMAGES }) : undefined;

  return (
    <form ref={form} className="licence-zip" onChange={update} onSubmit={(event) => event.preventDefault()}>
      <ZipDownloadButton imageIds={imageIds} label={t("zipSelected", { count: imageIds.length })} disabledReason={disabledReason} />
      {children}
    </form>
  );
}

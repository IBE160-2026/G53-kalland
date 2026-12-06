"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ZipDownloadButton } from "../find-images/zip-download-button";

// The Licences tab's ZIP of selected own images (Story 5.8, FR-37): a form around the licence table that
// counts the ticked `image` checkboxes the table renders, and "Download n selected as ZIP" above it. The
// button stays disabled, with its reason shown, until two images are ticked. Never submitted: the button
// fetches the ZIP itself.
export function LicenceZipSelection({ children }: { children: ReactNode }) {
  const t = useTranslations("licenceHistory");
  const [imageIds, setImageIds] = useState<string[]>([]);

  function update(event: FormEvent<HTMLFormElement>) {
    setImageIds([...new Set(new FormData(event.currentTarget).getAll("image").map(String))]);
  }

  return (
    <form className="licence-zip" onChange={update} onSubmit={(event) => event.preventDefault()}>
      <ZipDownloadButton
        imageIds={imageIds}
        label={t("zipSelected", { count: imageIds.length })}
        disabledReason={imageIds.length < 2 ? t("zipReason") : undefined}
      />
      {children}
    </form>
  );
}

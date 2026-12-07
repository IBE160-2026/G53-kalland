"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Alert, Button } from "@digdir/designsystemet-react";
import { DownloadIcon } from "@/app/_components/shell/icons";
import { fetchClientZip, saveBlob, type DownloadError } from "./client-download";

// The message key of each ZIP failure.
const ZIP_ERRORS = { notFound: "zipNotFound", busy: "zipBusy", failed: "zipFailed" } as const satisfies Record<DownloadError, string>;

// Download several images as one ZIP (Story 5.8, FR-37, UX-DR-37): a secondary button that fetches the ZIP
// of client copies and saves it. A status line announces the download; on a failure nothing is saved and a
// plain error shows. With `disabledReason` the button is disabled and the reason shows next to it, linked by
// aria-describedby (UX-DR-45). Both places offer only images the client already holds a licence for, so a
// ZIP from them records no new licence and the page needs no reload.
export function ZipDownloadButton({ imageIds, label, disabledReason }: { imageIds: string[]; label: string; disabledReason?: string }) {
  const t = useTranslations("findImages.download");
  const reasonId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<DownloadError | null>(null);
  const [started, setStarted] = useState<number | null>(null);
  // A changed selection clears the last download's status or error, so it never describes other images.
  const selection = imageIds.join(",");
  const [shownFor, setShownFor] = useState(selection);
  if (shownFor !== selection) {
    setShownFor(selection);
    setError(null);
    setStarted(null);
  }

  async function download() {
    setPending(true);
    setError(null);
    setStarted(null);
    const result = await fetchClientZip(imageIds);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    saveBlob(result.blob, result.filename);
    setStarted(imageIds.length);
  }

  return (
    <div className="zip-download">
      <div className="zip-download-action">
        <Button
          type="button"
          variant="secondary"
          data-size="sm"
          onClick={download}
          loading={pending}
          disabled={pending || disabledReason !== undefined}
          aria-describedby={disabledReason ? reasonId : undefined}
        >
          {!pending && <DownloadIcon />}
          {label}
        </Button>
        {disabledReason && (
          <p id={reasonId} className="checkout-reason">
            {disabledReason}
          </p>
        )}
      </div>
      {/* Always rendered, so a screen reader announces the text when it appears. */}
      <p role="status" className="zip-download-status">
        {started !== null && t("zipStarted", { count: started })}
      </p>
      {error && (
        <Alert role="alert" data-color="danger" data-size="sm">
          {t(ZIP_ERRORS[error])}
        </Alert>
      )}
    </div>
  );
}

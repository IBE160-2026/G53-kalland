"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Alert, Button } from "@digdir/designsystemet-react";
import { DownloadIcon } from "@/app/_components/shell/icons";
import { fetchClientCopy } from "./client-download";

// Download on an image the client may download (Stories 5.2, 5.3): fetches the client copy, then saves it
// under the file name the server gave. On a failure nothing is saved and a plain error shows under the
// button. `refreshAfter`: the download records a licence (a free first download), so the page reloads its
// data after it and the panel shows the image as the client's own.
export function ClientDownloadButton({ imageId, refreshAfter = false }: { imageId: string; refreshAfter?: boolean }) {
  const t = useTranslations("findImages.download");
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<"notFound" | "failed" | null>(null);

  async function download() {
    setPending(true);
    setError(null);
    const result = await fetchClientCopy(imageId);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const url = URL.createObjectURL(result.blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = result.filename;
    document.body.append(link);
    link.click();
    link.remove();
    // Revoked well after the click, so a slow browser has finished saving the file.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    if (refreshAfter) router.refresh();
  }

  return (
    <>
      <Button data-size="sm" onClick={download} loading={pending} disabled={pending}>
        {!pending && <DownloadIcon />}
        {t("button")}
      </Button>
      {error && (
        <Alert role="alert" data-color="danger" data-size="sm">
          {t(error === "notFound" ? "notFound" : "failed")}
        </Alert>
      )}
    </>
  );
}

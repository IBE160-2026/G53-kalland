"use client";

import { useTranslations } from "next-intl";
import { Alert, Button, Heading, Paragraph } from "@digdir/designsystemet-react";

// The one alert for a page that failed to render (UX-DR-48, NFR-7): a danger alert at the top of main
// with what failed, the generic next step and "Try again", which re-renders the page. The error itself
// is never shown: a server error is logged by onRequestError (instrumentation.ts), an error thrown in a
// client component goes to the browser console. `centred` is for pages outside the shells (Login, Set
// password, and the root layout's global error).
export function PageError({ retry, centred = false }: { retry: () => void; centred?: boolean }) {
  const t = useTranslations();
  const alert = (
    <Alert data-color="danger" role="alert" className="page-error">
      <Heading level={1} data-size="xs">
        {t("pageError.title")}
      </Heading>
      <Paragraph>{t("errors.unexpected")}</Paragraph>
      <Button variant="secondary" data-size="sm" onClick={() => retry()}>
        {t("pageError.retry")}
      </Button>
    </Alert>
  );
  return centred ? (
    <main id="main" className="centred-page">
      <div className="centred-card">{alert}</div>
    </main>
  ) : (
    <main id="main" className="page-main" tabIndex={-1}>
      {alert}
    </main>
  );
}

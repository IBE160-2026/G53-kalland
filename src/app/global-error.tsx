"use client";

import { NextIntlClientProvider } from "next-intl";
import "@digdir/designsystemet-css";
import "@/styles/theme/graphite.css";
import "./globals.css";
import messages from "../../messages/en.json";
import { instrumentSans } from "./_components/font";
import { PageError } from "./_components/page-error";

// The root layout failed to render: this page replaces it, so it brings its own document, styles and
// messages (no provider of the layout is mounted).
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en" data-color-scheme="light" className={instrumentSans.variable}>
      <head>
        <title>{messages.app.name}</title>
      </head>
      <body>
        <NextIntlClientProvider locale="en" messages={messages}>
          <PageError retry={retry} centred />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

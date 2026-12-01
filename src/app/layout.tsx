import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import "@digdir/designsystemet-css";
import "@/styles/theme/graphite.css";
import "./globals.css";
import { instrumentSans } from "./_components/font";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app");
  return { title: t("name"), description: t("description") };
}

// Light only (DESIGN.md): the theme's dark scheme is never selected.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-color-scheme="light" className={instrumentSans.variable}>
      <body>
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}

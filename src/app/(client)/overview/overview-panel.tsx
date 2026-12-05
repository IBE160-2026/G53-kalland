"use client";

import { useEffect, useRef, type ReactNode } from "react";
import NextLink from "next/link";
import { Link } from "@digdir/designsystemet-react";
import { useTranslations } from "next-intl";
import { useInlineDetails } from "@/app/_components/use-inline-details";

// The Overview's client Details panel: beside the sections above 1240 px; at ≤ 1240 px it sits below the
// page (CSS), so it is scrolled into view each time an image is selected, with "Close details" above it.
// The scroll has no behaviour of its own, so it follows the CSS scroll-behavior (never smooth with reduced
// motion).
export function OverviewPanel({ imageId, children }: { imageId: string; children: ReactNode }) {
  const t = useTranslations("wall");
  const inline = useInlineDetails();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (inline) ref.current?.scrollIntoView({ block: "start" });
  }, [inline, imageId]);

  return (
    <div className="overview-panel" ref={ref}>
      {inline && (
        <Link asChild className="wall-details-close">
          <NextLink href="/overview" scroll={false}>
            {t("closeDetails")}
          </NextLink>
        </Link>
      )}
      {children}
    </div>
  );
}

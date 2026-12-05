"use client";

import type { ReactNode } from "react";
import NextLink from "next/link";
import { Link } from "@digdir/designsystemet-react";
import { pressOnSpace } from "@/app/_components/link-button-keys";

// A licence title on the Overview that selects its image in the Details panel and, selected, clears it:
// a toggle button to assistive technology (`aria-pressed`; Space works like Enter) that stays a link.
export function ToggleLink({ href, pressed, children }: { href: string; pressed: boolean; children: ReactNode }) {
  return (
    <Link asChild>
      <NextLink href={href} scroll={false} role="button" aria-pressed={pressed} onKeyDown={pressOnSpace}>
        {children}
      </NextLink>
    </Link>
  );
}

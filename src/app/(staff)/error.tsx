"use client";

import { PageError } from "@/app/_components/page-error";

// A staff page that failed to render: the shell stays, the alert takes the page's place in main.
export default function StaffError({ retry }: { error: unknown; retry: () => void }) {
  return <PageError retry={retry} />;
}

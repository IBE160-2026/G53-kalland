"use client";

import { PageError } from "@/app/_components/page-error";

// A client page that failed to render: the shell stays, the alert takes the page's place in main.
export default function ClientError({ retry }: { error: unknown; retry: () => void }) {
  return <PageError retry={retry} />;
}

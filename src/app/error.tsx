"use client";

import { PageError } from "@/app/_components/page-error";

// Login, Set password, or a route-group layout that failed to render: the alert on the centred card,
// without navigation.
export default function RootError({ retry }: { error: unknown; retry: () => void }) {
  return <PageError retry={retry} centred />;
}

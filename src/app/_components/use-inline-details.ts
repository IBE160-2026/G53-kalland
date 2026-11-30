"use client";

import { useSyncExternalStore } from "react";

// At this width and below the Details panel opens inline: under the selected file row on Upload, under
// the selected full-row tile on a wall (UX-DR-19, UX-DR-49).
const INLINE_QUERY = "(max-width: 1240px)";

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(INLINE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

// The server renders the wide layout; the details move inline once the browser knows the width.
export function useInlineDetails(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(INLINE_QUERY).matches,
    () => false,
  );
}

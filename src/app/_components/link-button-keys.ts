import type { KeyboardEvent } from "react";

// For a link that is a toggle button to assistive technology (`role="button"`): Space works like Enter,
// once per press, like a button (a held Space repeats keydown).
export function pressOnSpace(event: KeyboardEvent<HTMLAnchorElement>) {
  if (event.key !== " " || event.repeat) return;
  event.preventDefault();
  event.currentTarget.click();
}

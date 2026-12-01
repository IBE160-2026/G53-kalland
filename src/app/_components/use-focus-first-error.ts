"use client";

import { useEffect, useRef } from "react";

// After a submit the server refused with field errors, focus moves to the first invalid field (UX-DR-48,
// UX-DR-50): Save is disabled while the action runs, so focus would otherwise fall back to the page and a
// keyboard user would have to find the error again. Runs on each new action state, never on first render.
export function useFocusFirstError(state: { fieldErrors?: Record<string, unknown> }) {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!state.fieldErrors || Object.keys(state.fieldErrors).length === 0) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);
  return formRef;
}

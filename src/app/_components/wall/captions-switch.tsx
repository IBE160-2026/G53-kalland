"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Switch } from "@digdir/designsystemet-react";
import { setShowCaptionsAction } from "./actions";

// The wall's "Show captions" switch (UX-DR-17). The wall follows `checked` at once; the choice is then
// stored with the account. If that fails, the switch and the wall go back and a message says so.
export function CaptionsSwitch({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  const t = useTranslations("wall");
  const [failed, setFailed] = useState(false);
  const [, startTransition] = useTransition();

  function change(value: boolean) {
    setFailed(false);
    onChange(value);
    startTransition(async () => {
      const result = await setShowCaptionsAction(value).catch(() => ({ ok: false }));
      if (result.ok) return;
      onChange(!value);
      setFailed(true);
    });
  }

  return (
    <div className="wall-captions">
      <Switch label={t("showCaptions")} checked={checked} onChange={(event) => change(event.target.checked)} data-size="sm" />
      <p className="wall-captions-error" role="status">
        {failed ? t("captionsNotSaved") : null}
      </p>
    </div>
  );
}

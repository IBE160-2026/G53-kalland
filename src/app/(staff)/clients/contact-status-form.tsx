"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Alert, Button } from "@digdir/designsystemet-react";
import type { Status } from "@/modules/accounts";
import type { FormState } from "@/modules/shared/errors";
import type { PersonNamespace } from "./contact-form";

// Deactivate / Reactivate a contact or a staff user (FR-5), without a confirm step: it is reversible.
// There is no delete. `action` gets the person's id in the hidden field `idName` and the new status.
// `describedBy` names a note about the button (the last active staff user, S9); the button stays usable,
// and the action's refusal shows in the error alert.
export function ContactStatusForm({
  personId,
  idName,
  name,
  status,
  action,
  namespace,
  describedBy,
}: {
  personId: string;
  idName: string;
  name: string;
  status: Status;
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  namespace: PersonNamespace;
  describedBy?: string;
}) {
  const t = useTranslations(namespace);
  const tRoot = useTranslations();
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  const next: Status = status === "active" ? "inactive" : "active";
  return (
    <form action={formAction} className="contact-status-form">
      <input type="hidden" name={idName} value={personId} />
      <input type="hidden" name="status" value={next} />
      <Button
        type="submit"
        variant="tertiary"
        data-size="sm"
        loading={pending}
        disabled={pending}
        aria-describedby={describedBy}
        aria-label={next === "inactive" ? t("deactivateLabel", { name }) : t("reactivateLabel", { name })}
      >
        {next === "inactive" ? t("deactivate") : t("reactivate")}
      </Button>
      {state.error && (
        <Alert role="alert" data-color="danger" data-size="sm">
          {tRoot(state.error)}
        </Alert>
      )}
    </form>
  );
}

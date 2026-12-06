"use client";

import { useActionState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Alert, Button } from "@digdir/designsystemet-react";
import type { SetupLinkState } from "../person-input";
import type { PersonNamespace } from "./contact-form";
import { SetupLinkPanel } from "./setup-link-panel";

// One person row with its "New setup link" action (FR-4): the new link's panel opens under the row. Used
// for contacts and staff users: `setupLinkAction` gets the person's id in the hidden field `idName`.
// `who` and `actions` are the row's server-rendered name and other actions.
export function ContactRow({
  personId,
  idName,
  name,
  who,
  actions,
  setupLinkAction,
  namespace,
}: {
  personId: string;
  idName: string;
  name: string;
  who: ReactNode;
  actions: ReactNode;
  setupLinkAction: (previous: SetupLinkState, formData: FormData) => Promise<SetupLinkState>;
  namespace: PersonNamespace;
}) {
  const t = useTranslations(namespace);
  const tRoot = useTranslations();
  const [state, formAction, pending] = useActionState<SetupLinkState, FormData>(setupLinkAction, {});

  return (
    <li className="contact-row">
      {who}
      <span className="contact-end">
        {actions}
        <form action={formAction} className="contact-status-form">
          <input type="hidden" name={idName} value={personId} />
          <Button
            type="submit"
            variant="tertiary"
            data-size="sm"
            loading={pending}
            disabled={pending}
            aria-label={t("newSetupLinkLabel", { name })}
          >
            {t("newSetupLink")}
          </Button>
        </form>
      </span>
      {state.error && (
        <Alert role="alert" data-color="danger" data-size="sm" className="contact-row-full">
          {tRoot(state.error)}
        </Alert>
      )}
      {state.link && (
        <div className="contact-row-full">
          <SetupLinkPanel key={state.link.url} name={name} link={state.link} namespace={namespace} />
        </div>
      )}
    </li>
  );
}

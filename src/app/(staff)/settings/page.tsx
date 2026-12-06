import { Heading } from "@digdir/designsystemet-react";
import { getTranslations } from "next-intl/server";
import { PageMain } from "@/app/_components/shell/shell";
import { AI_KEY_MAX, getAiSettingsView } from "@/modules/ai";
import { requireStaff } from "@/modules/auth";
import { removeAiKeyAction, saveAiSettingsAction } from "./actions";
import { AiSettingsForm } from "./ai-settings-form";

// Settings (FR-39, Story 6.3), reached from the account menu. No context sidebar. The AI section is the
// only one so far; the view holds no key material besides the last 4 characters of a saved key.
export default async function SettingsPage() {
  const actor = await requireStaff();
  const t = await getTranslations("settings");
  const view = await getAiSettingsView(actor);
  return (
    <PageMain>
      <Heading level={1} className="page-title">
        {t("title")}
      </Heading>
      <section aria-labelledby="settings-ai">
        <Heading level={2} data-size="sm" id="settings-ai">
          {t("ai.title")}
        </Heading>
        <AiSettingsForm view={view} keyMax={AI_KEY_MAX} saveAction={saveAiSettingsAction} removeKeyAction={removeAiKeyAction} />
      </section>
    </PageMain>
  );
}

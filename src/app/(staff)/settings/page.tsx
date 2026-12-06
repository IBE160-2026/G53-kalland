import { Button, Heading } from "@digdir/designsystemet-react";
import NextLink from "next/link";
import { getTranslations } from "next-intl/server";
import { PageMain } from "@/app/_components/shell/shell";
import { StatusTag } from "@/app/_components/status-tag";
import { listStaffUsers } from "@/modules/accounts";
import { AI_KEY_MAX, getAiSettingsView } from "@/modules/ai";
import { requireStaff } from "@/modules/auth";
import { getLicenceSettingsView, LICENCE_PRICE_MAX_MAJOR, LICENCE_TEXT_MAX } from "@/modules/licences";
import { ContactRow } from "../clients/contact-row";
import { ContactStatusForm } from "../clients/contact-status-form";
import { removeAiKeyAction, saveAiSettingsAction, saveLicenceSettingsAction } from "./actions";
import { AiSettingsForm } from "./ai-settings-form";
import { LicenceSettingsForm } from "./licence-settings-form";
import { newStaffSetupLinkAction, setStaffStatusAction } from "./staff-actions";

// Settings (FR-39, Story 6.3), reached from the account menu. No context sidebar. The AI section's view
// holds no key material besides the last 4 characters of a saved key. The Licence section (FR-40, Story 6.2)
// sets the price and text of the one licence type, with no version number shown. Staff users (FR-3, FR-5,
// Story 2.6) are managed like contacts: Add, Edit, New setup link, Deactivate or Reactivate, never delete. The last
// active staff user's Deactivate carries a note, and the module refuses it with a plain message (S9).
export default async function SettingsPage() {
  const actor = await requireStaff();
  const t = await getTranslations("settings");
  const tStaff = await getTranslations("staffUsers");
  const [view, licence, staff] = await Promise.all([getAiSettingsView(actor), getLicenceSettingsView(actor), listStaffUsers(actor)]);
  const activeCount = staff.filter((user) => user.status === "active").length;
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
      <section className="client-section" aria-labelledby="settings-licence">
        <Heading level={2} data-size="sm" id="settings-licence">
          {t("licence.title")}
        </Heading>
        <LicenceSettingsForm view={licence} priceMax={LICENCE_PRICE_MAX_MAJOR} textMax={LICENCE_TEXT_MAX} saveAction={saveLicenceSettingsAction} />
      </section>
      <section className="client-section staff-users" aria-labelledby="settings-staff">
        <div className="section-head">
          <Heading level={2} data-size="sm" id="settings-staff">
            {tStaff("title")}
          </Heading>
          <span className="staff-users-count">{tStaff("activeCount", { n: activeCount })}</span>
          <Button asChild variant="secondary" data-size="sm">
            <NextLink href="/settings/staff/new">{tStaff("add")}</NextLink>
          </Button>
        </div>
        <ul className="contact-list">
          {staff.map((user) => {
            const last = user.status === "active" && activeCount === 1;
            const noteId = `staff-last-${user.id}`;
            return (
              <ContactRow
                key={user.id}
                personId={user.id}
                idName="userId"
                name={user.name}
                setupLinkAction={newStaffSetupLinkAction}
                namespace="staffUsers"
                who={
                  <span className="contact-who">
                    <span className="contact-name">{user.id === actor.userId ? tStaff("you", { name: user.name }) : user.name}</span>
                    <span className="contact-details">{user.phone ? `${user.email}, ${user.phone}` : user.email}</span>
                  </span>
                }
                actions={
                  <>
                    {last && (
                      <span id={noteId} className="staff-users-note">
                        {tStaff("lastActiveNote")}
                      </span>
                    )}
                    <StatusTag state={user.status}>{tStaff(`status.${user.status}`)}</StatusTag>
                    <Button asChild variant="tertiary" data-size="sm">
                      <NextLink href={`/settings/staff/${user.id}/edit`} aria-label={tStaff("editLabel", { name: user.name })}>
                        {tStaff("edit")}
                      </NextLink>
                    </Button>
                    <ContactStatusForm
                      key={`${user.status}-${last}`}
                      personId={user.id}
                      idName="userId"
                      name={user.name}
                      status={user.status}
                      action={setStaffStatusAction}
                      namespace="staffUsers"
                      describedBy={last ? noteId : undefined}
                    />
                  </>
                }
              />
            );
          })}
        </ul>
      </section>
    </PageMain>
  );
}

import { Heading } from "@digdir/designsystemet-react";
import { getTranslations } from "next-intl/server";
import { PageMain } from "@/app/_components/shell/shell";
import { requireStaff } from "@/modules/auth";
import { ContactForm } from "../../../clients/contact-form";
import { createStaffUserAction } from "../../staff-actions";

// Add staff user (FR-3, FR-4, Story 2.6). Saving shows the new setup link; Cancel returns to Settings.
export default async function NewStaffUserPage() {
  await requireStaff();
  const t = await getTranslations("staffUsers");

  return (
    <PageMain>
      <Heading level={1} className="page-title">
        {t("form.addTitle")}
      </Heading>
      <ContactForm
        action={createStaffUserAction}
        initial={{ name: "", email: "", phone: "" }}
        cancelHref="/settings"
        backLabel={t("backTo")}
        namespace="staffUsers"
      />
    </PageMain>
  );
}

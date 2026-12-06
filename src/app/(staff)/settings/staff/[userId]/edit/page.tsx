import { Heading } from "@digdir/designsystemet-react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { PageMain } from "@/app/_components/shell/shell";
import { getStaffUserForStaff, type StaffUser } from "@/modules/accounts";
import { requireStaff } from "@/modules/auth";
import { NotFound } from "@/modules/shared/errors";
import { ContactForm } from "../../../../clients/contact-form";
import { updateStaffUserAction } from "../../../staff-actions";

// Edit staff user (FR-3, Story 2.6): the same form as Add staff user, filled in. Not found for a contact's,
// an unknown or a malformed id.
export default async function EditStaffUserPage({ params }: PageProps<"/settings/staff/[userId]/edit">) {
  const actor = await requireStaff();
  const parsed = z.uuid().safeParse((await params).userId);
  if (!parsed.success) notFound();
  let user: StaffUser;
  try {
    user = await getStaffUserForStaff(actor, parsed.data);
  } catch (error) {
    if (error instanceof NotFound) notFound();
    throw error;
  }
  const t = await getTranslations("staffUsers");

  return (
    <PageMain>
      <Heading level={1} className="page-title">
        {t("form.editTitle", { name: user.name })}
      </Heading>
      <ContactForm
        action={updateStaffUserAction.bind(null, user.id)}
        initial={{ name: user.name, email: user.email, phone: user.phone ?? "" }}
        cancelHref="/settings"
        backLabel={t("backTo")}
        namespace="staffUsers"
      />
    </PageMain>
  );
}

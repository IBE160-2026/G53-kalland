import { Tag } from "@digdir/designsystemet-react";
import { getTranslations } from "next-intl/server";
import type { LicenceLogRow } from "@/modules/licences";
import { formatOsloDateTime } from "@/modules/shared/time";

// The staff Status cell of a licence (FR-25, Story 5.7): Active, or Revoked with who, when and why, plus
// "Credit flagged" for a revoked paid licence. Shared by the Licences tab and the client card.
export async function LicenceStatus({ row }: { row: LicenceLogRow }) {
  const t = await getTranslations("licences");
  if (!row.revokedAt) return t("statusActive");
  return (
    <div className="licence-status">
      <span className="licence-status-tags">
        <Tag data-color="danger" data-size="sm">
          {t("statusRevoked")}
        </Tag>
        {row.creditFlagged && (
          <Tag data-color="warning" data-size="sm">
            {t("statusCreditFlagged")}
          </Tag>
        )}
      </span>
      <span className="licence-status-detail">
        {t("statusRevokedBy", { name: row.revokedByName ?? "", date: formatOsloDateTime(row.revokedAt), reason: row.revokeReason ?? "" })}
      </span>
    </div>
  );
}

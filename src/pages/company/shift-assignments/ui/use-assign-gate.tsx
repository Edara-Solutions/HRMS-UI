import { useIsFetching } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { companyAccessPolicyQuery, useCompanyAccess } from "@/shared/api";
import { Skeleton } from "@/shared/ui/skeleton";

type Assigning =
  | "POST /api/v1/company/users/{publicId}/shift-assignments"
  | "POST /api/v1/company/shift-assignments/bulk";

/** What stands in place of the form while a Shift cannot be assigned; `null` when it can. */
export function useAssignGate(operation: Assigning) {
  const { t } = useTranslation(["shift-assignments", "people"]);
  const access = useCompanyAccess();
  const identity = access.user?.publicId ?? "";
  const readingAccess =
    useIsFetching({ queryKey: companyAccessPolicyQuery(identity).queryKey }) > 0;
  const assigns = access.availability(operation);

  if (access.availability("GET /api/v1/company/shifts").state !== "enabled")
    return <p className="text-sm">{t("panel.shiftsHidden")}</p>;
  if (assigns.state === "enabled") return null;
  if (assigns.state === "hidden") return <p className="text-sm">{t("panel.notAllowed")}</p>;
  if (assigns.state === "disabled" && assigns.reason === "access-unverified" && readingAccess)
    return (
      <output aria-label={t("panel.loading")} className="block">
        <Skeleton className="h-36 w-full" />
      </output>
    );
  const why =
    assigns.reason !== "restricted-mode"
      ? t(`people:restriction.${assigns.reason}`)
      : t("panel.readOnly");
  return <p className="text-sm">{why}</p>;
}

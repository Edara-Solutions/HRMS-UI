import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import { companyShiftsQuery } from "@/features/company-shifts";
import { companyAccessPolicyQuery, useCompanyAccess } from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";

type Assigning =
  | "POST /api/v1/company/users/{publicId}/shift-assignments"
  | "POST /api/v1/company/shift-assignments/bulk"
  | "POST /api/v1/company/users/{publicId}/shift-assignments/corrections";

/** What stands in place of the form while a Shift cannot be assigned; `null` when it can. */
function useAssignGate(operation: Assigning) {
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

/**
 * The Shifts a form offers and the one it has chosen. `unavailable` stands in place of the form
 * while there is nothing to offer.
 */
export function useAssignShifts(operation: Assigning, shiftPublicId: string | null) {
  const { t } = useTranslation("shift-assignments");
  const identity = useCompanyAccess().user?.publicId ?? "";
  const gate = useAssignGate(operation);
  const shifts = useQuery({ ...companyShiftsQuery(identity), enabled: !gate });
  // Shifts already read are not offered behind a closed gate, so that nothing is previewed.
  const items = gate ? [] : (shifts.data?.items ?? []);
  const chosen = items.find((shift) => shift.publicId === shiftPublicId);

  function unavailable() {
    if (gate) return gate;
    if (shifts.isPending) return <Skeleton className="h-36 w-full" />;
    if (shifts.isError)
      return (
        <div role="alert" className="space-y-2 text-sm">
          <p>{t("panel.shiftsFailed")}</p>
          <Button intent="action" size="sm" onClick={() => void shifts.refetch()}>
            {t("list.retry")}
          </Button>
        </div>
      );
    return items.length === 0 ? <p className="text-sm">{t("noShifts.hint")}</p> : null;
  }

  return {
    items,
    chosen,
    /** Chosen, and no longer among them. */
    gone: !gate && shiftPublicId !== null && shifts.data !== undefined && chosen === undefined,
    unavailable: unavailable(),
  };
}

/** A Shift deleted meanwhile is found out by reading the Shifts again. */
export function useReadShiftsAgain(missing: boolean) {
  const queryClient = useQueryClient();
  const identity = useCompanyAccess().user?.publicId ?? "";
  useEffect(() => {
    if (missing)
      void queryClient.invalidateQueries({ queryKey: companyShiftsQuery(identity).queryKey });
  }, [missing, identity, queryClient]);
}

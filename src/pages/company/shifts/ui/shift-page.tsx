import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { isCompanyBlocked, OperationRefusal, useCompanyAccess } from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { CompanyAccessNotice } from "@/shared/ui/company-access-notice";
import { Skeleton } from "@/shared/ui/skeleton";

import { companyShiftQuery } from "../api/company-shifts";
import { About } from "./about";
import { BackToShifts } from "./back-to-shifts";
import { ClockChoice } from "./clock-choice";
import { DeleteShiftDialog } from "./delete-shift-dialog";
import { RenameShiftDialog } from "./rename-shift-dialog";
import { RestNotice } from "./rest-notice";
import { RotationPreview } from "./rotation-preview";
import { ShiftDays } from "./shift-days";
import { useShiftWords } from "./use-shift-words";

export function ShiftPage({ publicId }: { publicId: string }) {
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  const access = useCompanyAccess();
  const navigate = useNavigate();
  const identity = access.user?.publicId ?? "";
  const detail = useQuery({
    ...companyShiftQuery(identity, publicId),
    enabled: Boolean(identity),
  });
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [previewFrom, setPreviewFrom] = useState<string>();
  const update = access.availability("PATCH /api/v1/company/shifts/{shiftPublicId}");
  const remove = access.availability("DELETE /api/v1/company/shifts/{shiftPublicId}");

  if (isCompanyBlocked(detail.error)) throw detail.error;
  if (detail.error instanceof OperationRefusal && [403, 404].includes(detail.error.status))
    throw detail.error;
  if (!access.user) return null;
  const shift = detail.data;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <BackToShifts />
      {access.policy && <CompanyAccessNotice {...access.policy} />}
      {detail.isPending ? (
        <Skeleton className="h-96 w-full" />
      ) : !shift ? (
        <div role="alert" className="space-y-2">
          <p>{t("state.loadFailed")}</p>
          <Button intent="action" onClick={() => void detail.refetch()}>
            {t("state.retry")}
          </Button>
        </div>
      ) : (
        <>
          <header className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="min-w-0 text-2xl font-semibold tracking-tight [overflow-wrap:anywhere]">
              <bdi>{shift.name}</bdi>
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <ClockChoice />
              {update.state !== "hidden" && (
                <Button
                  intent="action"
                  disabled={update.state !== "enabled"}
                  aria-label={t("shifts.renameNamed", { name: shift.name })}
                  onClick={() => setRenaming(true)}
                >
                  {t("shifts.rename")}
                </Button>
              )}
              {remove.state !== "hidden" && (
                <Button
                  intent="destructive-trigger"
                  disabled={remove.state !== "enabled"}
                  aria-label={t("shifts.deleteNamed", { name: shift.name })}
                  onClick={() => setDeleting(true)}
                >
                  {t("shifts.delete")}
                </Button>
              )}
            </div>
          </header>
          <ShiftDays
            adviseRest={update.state !== "hidden"}
            days={shift.days}
            repeats={shift.repeats}
            label={t(shift.repeats === "week" ? "shifts.weekOf" : "shifts.daysOf", {
              name: shift.name,
            })}
          />
          {update.state !== "hidden" && <RestNotice days={shift.days} repeats={shift.repeats} />}
          <p className="text-sm">{words.summary(shift.days, shift.repeats)}</p>
          {shift.repeats === "rotation" && (
            <RotationPreview days={shift.days} chosen={previewFrom} onChoose={setPreviewFrom} />
          )}
          <dl className="text-sm">
            <dt className="flex items-center gap-1.5 font-semibold">
              {t("shifts.worksOnHolidays")}
              <About topic="holidays" name={t("shifts.worksOnHolidays")} />
            </dt>
            <dd>{t(shift.worksOnHolidays ? "shifts.yes" : "shifts.no")}</dd>
          </dl>
        </>
      )}
      <RenameShiftDialog
        shift={renaming && shift ? shift : null}
        onClose={() => setRenaming(false)}
      />
      <DeleteShiftDialog
        shift={deleting && shift ? shift : null}
        onClose={() => setDeleting(false)}
        onDeleted={() => navigate({ to: "/company/shifts" })}
      />
    </div>
  );
}

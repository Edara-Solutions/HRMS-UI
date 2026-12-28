import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Clock, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { companyShiftsQuery } from "@/features/company-shifts";
import { isCompanyBlocked, OperationRefusal, useCompanyAccess } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName, sortByEntryName } from "@/shared/i18n";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { CompanyAccessNotice } from "@/shared/ui/company-access-notice";
import { DataTable } from "@/shared/ui/data-table";
import { EmptyState } from "@/shared/ui/empty-state";
import { Skeleton } from "@/shared/ui/skeleton";

import type { Shift } from "../api/company-shifts";
import { ClockChoice } from "./clock-choice";
import { DeleteShiftDialog } from "./delete-shift-dialog";
import { RenameShiftDialog } from "./rename-shift-dialog";
import { useShiftWords } from "./use-shift-words";
import { WeekStrip } from "./week-strip";

export function ShiftsPage() {
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  const locale = usePreferencesStore((state) => state.locale);
  const access = useCompanyAccess();
  const navigate = useNavigate();
  const identity = access.user?.publicId ?? "";
  const list = useQuery({ ...companyShiftsQuery(identity), enabled: Boolean(identity) });
  const [renaming, setRenaming] = useState<Shift | null>(null);
  const [deleting, setDeleting] = useState<Shift | null>(null);
  const [success, setSuccess] = useState<"deleted" | "renamed" | null>(null);
  const successRef = useRef<HTMLParagraphElement>(null);
  // A deleted row takes its buttons with it, so the message takes the focus.
  useEffect(() => {
    if (success === "deleted") successRef.current?.focus();
  }, [success]);
  const create = access.availability("POST /api/v1/company/shifts");
  const update = access.availability("PATCH /api/v1/company/shifts/{shiftPublicId}");
  const remove = access.availability("DELETE /api/v1/company/shifts/{shiftPublicId}");

  if (isCompanyBlocked(list.error)) throw list.error;
  if (list.error instanceof OperationRefusal && [403, 404].includes(list.error.status))
    throw list.error;
  if (!access.user) return null;

  const link = (shift: Shift) => (
    <Link
      to="/company/shifts/$publicId"
      params={{ publicId: shift.publicId }}
      className="font-medium text-[var(--color-primary)] underline-offset-4 break-words hover:underline"
    >
      <bdi>{entryName(shift, locale)}</bdi>
    </Link>
  );
  const nextChange = (shift: Shift) =>
    shift.nextChangeOn && (
      <span className="block text-[var(--color-text-muted)]">
        {t("shifts.nextChange", { date: words.date(shift.nextChangeOn) })}
      </span>
    );
  const holidays = (shift: Shift) => t(shift.worksOnHolidays ? "shifts.yes" : "shifts.no");

  function offer(shift: Shift, open: (shift: Shift) => void) {
    return () => {
      setSuccess(null);
      open(shift);
    };
  }

  const actions = (shift: Shift) => (
    <div className="flex justify-end gap-2">
      {update.state !== "hidden" && (
        <Button
          intent="action"
          size="sm"
          disabled={update.state !== "enabled"}
          aria-label={t("shifts.renameNamed", { name: entryName(shift, locale) })}
          onClick={offer(shift, setRenaming)}
        >
          {t("shifts.rename")}
        </Button>
      )}
      {remove.state !== "hidden" && (
        <Button
          intent="destructive-trigger"
          size="sm"
          disabled={remove.state !== "enabled"}
          aria-label={t("shifts.deleteNamed", { name: entryName(shift, locale) })}
          onClick={offer(shift, setDeleting)}
        >
          {t("shifts.delete")}
        </Button>
      )}
    </div>
  );

  const items = sortByEntryName(list.data?.items ?? [], locale);
  // The row as read again, so a name someone else changed meanwhile reaches the open dialog.
  const renamed = items.find((shift) => shift.publicId === renaming?.publicId) ?? renaming;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t("shifts.title")}</h1>
          <p className="max-w-2xl text-sm text-[var(--color-text-muted)]">{t("shifts.intro")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ClockChoice />
          {create.state !== "hidden" && (
            <Button
              intent="cta"
              leadingIcon={<Plus aria-hidden="true" size={17} />}
              disabled={create.state !== "enabled"}
              onClick={() => void navigate({ to: "/company/shifts/new" })}
            >
              {t("shifts.add")}
            </Button>
          )}
        </div>
      </header>

      {access.policy && <CompanyAccessNotice {...access.policy} />}
      {list.isPending ? (
        <Skeleton className="h-36 w-full" />
      ) : list.isError ? (
        <div role="alert" className="space-y-2">
          <p>{t("state.loadFailed")}</p>
          <Button intent="action" onClick={() => void list.refetch()}>
            {t("state.retry")}
          </Button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Clock}
          title={t("shifts.empty")}
          description={create.state === "enabled" ? t("shifts.emptyHint") : undefined}
        />
      ) : (
        <Card>
          <DataTable
            items={items}
            getRowKey={(shift) => shift.publicId}
            minWidth="720px"
            mobileBreakpoint="xl"
            columns={[
              {
                id: "name",
                header: t("shifts.column.name"),
                cell: (shift) => <div className="max-w-60">{link(shift)}</div>,
              },
              {
                id: "week",
                header: t("shifts.column.week"),
                cell: (shift) => <WeekStrip days={shift.days} repeats={shift.repeats} />,
              },
              {
                id: "hours",
                header: t("shifts.column.hours"),
                cell: (shift) => (
                  <>
                    {words.pattern(shift.days, shift.repeats)}
                    {nextChange(shift)}
                  </>
                ),
              },
              {
                id: "total",
                header: t("shifts.column.total"),
                cell: (shift) => words.total(shift.days, shift.repeats),
              },
              { id: "holidays", header: t("shifts.column.holidays"), cell: holidays },
              { id: "actions", header: t("shifts.column.actions"), cell: actions, align: "end" },
            ]}
            renderMobileItem={(shift) => (
              <div className="space-y-2 border-b border-[var(--color-border)] p-4 text-sm last:border-b-0">
                <p>{link(shift)}</p>
                <WeekStrip days={shift.days} repeats={shift.repeats} />
                <p>{words.pattern(shift.days, shift.repeats)}</p>
                {nextChange(shift)}
                <p className="text-[var(--color-text-muted)]">
                  {words.total(shift.days, shift.repeats)}
                </p>
                <p className="text-[var(--color-text-muted)]">
                  {t("shifts.column.holidays")}: {holidays(shift)}
                </p>
                {actions(shift)}
              </div>
            )}
          />
        </Card>
      )}
      {success && (
        <p ref={successRef} role="status" tabIndex={-1} className="text-sm">
          {t(`shifts.${success}`)}
        </p>
      )}

      <RenameShiftDialog
        shift={renaming && renamed}
        onClose={() => setRenaming(null)}
        onRenamed={() => setSuccess("renamed")}
      />
      <DeleteShiftDialog
        shift={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => setSuccess("deleted")}
      />
    </div>
  );
}

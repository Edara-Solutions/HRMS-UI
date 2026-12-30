import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Repeats } from "@/features/company-shifts";
import { AffectedPeople, useSendOnce, useShiftWords } from "@/features/company-shifts";
import {
  classifyMutationFailure,
  useCompanyAccess,
  useCompanyMutationRecovery,
} from "@/shared/api";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

import {
  cancelShiftHours,
  clashingPeople,
  isHoursConflict,
  refreshShiftHours,
  shiftHoursQuery,
} from "../api/shift-hours";
import { daysDiffer, differences, lineOfSets } from "../model/hours-effect";
import { type HoursList, type HoursSet, listedPeriods } from "../model/hours-over-time";

interface CancelHoursDialogProps {
  shiftPublicId: string;
  repeats: Repeats;
  today: string;
  /** The planned change and the hours as they were when it was asked about; closed without. */
  change: { set: HoursSet; list: HoursList } | null;
  onClose: () => void;
  onCancelled: () => void;
  /** Someone else changed the hours, so this cannot be answered any more. */
  onOutdated: () => void;
}

export function CancelHoursDialog(props: CancelHoursDialogProps) {
  const { shiftPublicId, repeats, today, change, onClose, onCancelled, onOutdated } = props;
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  const access = useCompanyAccess();
  const recover = useCompanyMutationRecovery();
  const queryClient = useQueryClient();
  const identity = access.user?.publicId ?? "";
  const [failure, setFailure] = useState<string | null>(null);
  const failureRef = useRef<HTMLParagraphElement>(null);
  const cancel = access.availability(
    "POST /api/v1/company/shifts/{shiftPublicId}/hours/{hoursPublicId}/cancel",
  );

  /** A cancel whose answer was lost may have been made: the hours say which. */
  async function settleLost(hoursPublicId: string) {
    try {
      const list = await queryClient.fetchQuery({
        ...shiftHoursQuery(identity, shiftPublicId),
        staleTime: 0,
      });
      if (list.items.some((set) => set.publicId === hoursPublicId && set.cancelledAt !== null)) {
        close();
        onCancelled();
      } else {
        setFailure(t("shifts.hours.notCancelled"));
      }
    } catch {
      setFailure(t("shifts.outcome.uncertain"));
    }
  }

  const mutation = useMutation({
    retry: false,
    mutationFn: cancelShiftHours,
    onSuccess: async () => {
      await refreshShiftHours(queryClient, identity, shiftPublicId);
      close();
      onCancelled();
    },
    onError: async (error, { hoursPublicId }) => {
      await Promise.all([recover(error), refreshShiftHours(queryClient, identity, shiftPublicId)]);
      const { kind } = classifyMutationFailure(error);
      // Said from the refusal itself, for as long as the question is open.
      if (clashingPeople(error)) return;
      if (isHoursConflict(error)) {
        close();
        onOutdated();
      } else if (kind === "uncertain") {
        await settleLost(hoursPublicId);
      } else {
        setFailure(t(`shifts.outcome.${kind}`));
      }
    },
  });

  const once = useSendOnce(mutation.mutateAsync);

  function close() {
    setFailure(null);
    mutation.reset();
    onClose();
  }

  const affected = clashingPeople(mutation.error);
  const overlapRef = useRef<HTMLDivElement>(null);

  // The confirm button that had focus was disabled while cancelling.
  useEffect(() => {
    if (failure) {
      failureRef.current?.focus();
    }
  }, [failure]);
  useEffect(() => {
    if (affected && !mutation.isPending) overlapRef.current?.focus();
  }, [affected, mutation.isPending]);

  const instead = change
    ? differences(
        listedPeriods(change.list),
        lineOfSets(
          change.list.items.filter((set) => set.publicId !== change.set.publicId),
          today,
        ),
        today,
        repeats,
      )
    : [];

  /** What would apply on the stretch's dates, and what changes about holidays. */
  function whatApplies(stretch: (typeof instead)[number]) {
    const { before, after, weekdays } = stretch;
    const worked = after.days.map((day, index) =>
      (weekdays?.includes(index) ?? true) ? day : ({ kind: "off" } as const),
    );
    return [
      daysDiffer(stretch) && `${words.pattern(worked, repeats) || words.kind("off")}.`,
      before.worksOnHolidays !== after.worksOnHolidays &&
        t(after.worksOnHolidays ? "shifts.will.holidaysOn" : "shifts.will.holidaysOff"),
    ]
      .filter(Boolean)
      .join(" ");
  }

  return (
    <ConfirmDialog
      open={change !== null}
      title={t("shifts.hours.cancelTitle")}
      description={
        change ? t("shifts.hours.cancelText", { date: words.date(change.set.startsOn) }) : ""
      }
      cancelLabel={t("shifts.hours.keep")}
      confirmLabel={t("shifts.hours.cancelConfirm")}
      tone="destructive"
      isLoading={mutation.isPending}
      cancelDisabled={mutation.isPending}
      confirmDisabled={cancel.state !== "enabled" || affected !== undefined}
      onClose={close}
      onConfirm={() => {
        if (change && cancel.state === "enabled") {
          setFailure(null);
          once.send({ shiftPublicId, hoursPublicId: change.set.publicId });
        }
      }}
    >
      <ul className="mt-2 space-y-1 text-sm">
        {instead.map((stretch) => (
          <li key={stretch.startsOn}>
            {t("shifts.will.line", {
              dates: words.dates(stretch.startsOn, stretch.endsOn, today),
              changes: whatApplies(stretch),
            })}
          </li>
        ))}
        {change && instead.length === 0 && <li>{t("shifts.hours.cancelSame")}</li>}
      </ul>
      {affected && (
        <div ref={overlapRef} tabIndex={-1} className="mt-3">
          <AffectedPeople people={affected} wayOn={t("shifts.clash.wayOn.cancelHours")} />
        </div>
      )}
      {failure && (
        <p ref={failureRef} role="alert" tabIndex={-1} className="mt-3 text-sm">
          {failure}
        </p>
      )}
    </ConfirmDialog>
  );
}

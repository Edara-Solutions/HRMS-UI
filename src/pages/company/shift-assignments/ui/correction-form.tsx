import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import {
  ClashExplanation,
  DateField,
  DAY_HOURS,
  PeriodFields,
  Problem,
  shiftHoursQuery,
  useShiftWords,
} from "@/features/company-shifts";
import { OperationRefusal, useCompanyAccess, useRecordRefusal } from "@/shared/api";
import { addDays } from "@/shared/lib/date-edge";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";

import {
  correctionPreviewQuery,
  dayCorrectionPreviewQuery,
  type HistoryChange,
} from "../api/history";
import { isUnconfirmed, type ScheduledPerson } from "../model/assignment";
import {
  assignmentCorrection,
  changedDays,
  type CorrectionTask,
  cycleDay1,
  dayCorrection,
  holdsRotation,
  keptCycle,
  type PastAssignment,
  rotationSpan,
} from "../model/history";
import { DayEffect, PeriodsEffect } from "./correction-effect";
import { useRecordWords } from "./history-entry";
import { PreviewFailed } from "./preview-failed";
import { ShiftChoice } from "./shift-choice";
import { useAssignShifts, useReadShiftsAgain } from "./use-assign-shifts";

/** The server's limit on a reason. */
const REASON_LIMIT = 1000;
const refusedFields = ["startsOn", "endsOn", "date", "shiftPublicId"] as const;

export interface FailedChange {
  change: HistoryChange;
  error: unknown;
}

interface CorrectionFormProps {
  person: ScheduledPerson;
  task: CorrectionTask;
  /** Their Shifts as the history lists them. */
  records: readonly PastAssignment[];
  onChange: (task: CorrectionTask) => void;
  onSave: (change: HistoryChange) => void;
  onClose: () => void;
  saving: boolean;
  failed: FailedChange | null;
  /** Writing is restricted for now; what was typed is kept. */
  closed: boolean;
}

export const isConflict = (error: unknown) =>
  error instanceof OperationRefusal && error.status === 409 && !error.clashes;

/** One correction: what it becomes, why, and what it would do. */
export function CorrectionForm(props: CorrectionFormProps) {
  const { person, task, records, onChange, onSave, onClose, saving, failed, closed } = props;
  const { t } = useTranslation(["shift-assignments", "organization"]);
  const identity = useCompanyAccess().user?.publicId ?? "";
  const words = useRecordWords();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const { publicId } = person;
  const ofDay = task.kind === "day" || task.kind === "removeDay";
  const shifts = useAssignShifts(
    "POST /api/v1/company/users/{publicId}/shift-assignments/corrections",
    task.kind === "shift" ? task.shiftPublicId : null,
  );
  const isRotation = shifts.chosen?.repeats === "rotation";
  const cycle = task.kind === "shift" ? keptCycle(task) : null;
  // Moving Day 1 back needs every length the cycle has had, not only the one it has now.
  const movedBefore =
    task.kind === "shift" && isRotation && Boolean(cycle && task.from && task.from < cycle);
  const hours = useQuery({
    ...shiftHoursQuery(identity, (task.kind === "shift" && task.shiftPublicId) || ""),
    enabled: movedBefore,
  });
  const span = hours.data && !hours.isError ? rotationSpan(hours.data.items) : undefined;
  const shiftBody = ofDay ? null : assignmentCorrection(task, span);
  const dayBody = ofDay ? dayCorrection(task) : null;
  const shiftPreview = useQuery({
    ...correctionPreviewQuery(identity, publicId, shiftBody),
    enabled: shiftBody !== null && !closed,
  });
  const dayPreview = useQuery({
    ...dayCorrectionPreviewQuery(identity, publicId, dayBody),
    enabled: dayBody !== null && !closed,
  });
  const preview = ofDay ? dayPreview : shiftPreview;
  const body = ofDay ? dayBody : shiftBody;
  useRecordRefusal(preview.error);

  // The save's answer counts while the form still asks for the same.
  const sameAsSaved =
    failed !== null &&
    failed.change.kind !== "cancel" &&
    JSON.stringify(failed.change.body) === JSON.stringify(body);
  // After a conflict the change is previewed again, and can be saved once that has answered.
  const conflicted = sameAsSaved && isConflict(failed.error);
  const error =
    sameAsSaved && !conflicted ? failed.error : preview.isFetching ? null : preview.error;
  const refusal = error instanceof OperationRefusal ? error : null;
  useReadShiftsAgain(refusal?.status === 404);

  const checked = body !== null && preview.isSuccess && !preview.isFetching && !closed;
  // Adding what is already in force writes nothing, so it is not offered as a save.
  const added = shiftPreview.data;
  const nothing =
    checked &&
    shiftBody !== null &&
    shiftBody.replacesPublicId === undefined &&
    added !== undefined &&
    added.replacedPublicIds.length === 0 &&
    // A Rotation added inside its own days starts its cycle again, though no Shift differs.
    (isRotation
      ? shiftBody.assignment !== undefined && holdsRotation(records, shiftBody.assignment)
      : changedDays(added.currentPeriods, added.periods).length === 0);
  const ready = checked && !refusal && !nothing && task.reason.trim() !== "";

  function save() {
    const given = { publicId, reason: task.reason };
    if (ofDay && dayBody) onSave({ kind: "day", ...given, body: dayBody });
    else if (shiftBody) onSave({ kind: "shift", ...given, body: shiftBody });
  }

  const refusedField = refusedFields.find((name) =>
    refusal?.invalidParams.some((path) => path.split("/").at(-1) === name),
  );
  // An overlap on the days after the last one is named there too, and is explained as any other.
  const atLastDay = task.kind === "shift" && refusedField === "endsOn" && !refusal?.clashes;

  function refused() {
    // A last day that was not taken is said beside it.
    if (!refusal || atLastDay) return null;
    if (refusal.clashes)
      return (
        <ClashExplanation name={person.name} clashes={refusal.clashes} wayOn={t("correct.wayOn")} />
      );
    if (
      task.kind === "remove" &&
      refusal.invalidParams.some((path) => path.split("/").at(-1) === "replacesPublicId")
    )
      return <Problem>{t("correct.refused.revived")}</Problem>;
    const reason =
      refusal.status === 404 ? "notFound" : refusal.status === 409 ? "conflict" : "other";
    return (
      <Problem>
        {refusedField ? t(`correct.refused.${refusedField}`) : t(`refusal.${reason}`)}
      </Problem>
    );
  }

  function effect(): ReactNode {
    if (closed) return null;
    if (movedBefore && span === undefined) {
      if (!hours.isError && !hours.data)
        return <p className="text-[var(--color-text-muted)]">{t("panel.checking")}</p>;
      return (
        <div className="space-y-2">
          <p>
            {t("correct.unknownRotation", {
              shift: task.record && words.shift(task.record),
              date: cycle && words.date(cycle),
            })}
          </p>
          <Button intent="action" size="sm" onClick={() => void hours.refetch()}>
            {t("list.retry")}
          </Button>
        </div>
      );
    }
    if (task.kind === "shift" && task.from && shifts.gone) {
      if (cycle && task.from < cycle)
        return (
          <p>
            {t("correct.deletedRotation", {
              shift: task.record && words.shift(task.record),
              date: words.date(cycle),
            })}
          </p>
        );
    }
    if (body === null) return <p>{t("correct.incomplete")}</p>;
    if (nothing) return <p>{t("correct.already")}</p>;
    if (refusal) return null;
    if (preview.isFetching || preview.isPending)
      return <p className="text-[var(--color-text-muted)]">{t("panel.checking")}</p>;
    if (preview.isError)
      return <PreviewFailed error={preview.error} onRetry={() => void preview.refetch()} />;
    const told = { name: person.name };
    if (ofDay)
      return (
        dayPreview.data && (
          <DayEffect
            {...told}
            date={task.record.date}
            before={dayPreview.data.before}
            after={dayPreview.data.after}
            notified={dayPreview.data.notified}
          />
        )
      );
    // A deleted Shift is not among those offered; its cycle date says it is a Rotation.
    const day1 =
      task.kind === "shift" && (isRotation || (shifts.gone && cycle))
        ? cycleDay1(task, span)
        : undefined;
    return (
      shiftPreview.data && (
        <>
          <PeriodsEffect
            {...told}
            currentPeriods={shiftPreview.data.currentPeriods}
            periods={shiftPreview.data.periods}
            notified={shiftPreview.data.notified}
          />
          {day1 && <p>{t("effect.rotation", { date: words.date(day1) })}</p>}
        </>
      )
    );
  }

  const title = task.kind === "shift" && !task.record ? "add" : task.kind;

  return (
    <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-2)] p-3 text-[13px]">
      <h3 ref={heading} tabIndex={-1} className="font-semibold outline-none">
        {t(`correct.title.${title}`)}
      </h3>
      <fieldset disabled={saving} className="min-w-0 space-y-3">
        {task.kind === "shift" && (
          <ShiftFields
            person={person}
            task={task}
            shifts={shifts}
            refusedLastDay={atLastDay ? t("correct.refused.endsOn") : null}
            onChange={onChange}
          />
        )}
        {task.kind === "day" && <DayFields task={task} onChange={onChange} />}
        <div className="space-y-1.5">
          <Label htmlFor="correct-reason">{t("correct.reason")}</Label>
          <Textarea
            id="correct-reason"
            rows={2}
            maxLength={REASON_LIMIT}
            aria-describedby="correct-notice"
            value={task.reason}
            onChange={(event) => onChange({ ...task, reason: event.target.value })}
          />
          <p id="correct-notice" className="text-xs text-[var(--color-text-muted)]">
            {t("correct.notice")}
          </p>
        </div>
      </fieldset>
      {(task.kind === "remove" || task.kind === "removeDay") && (
        <p>
          {task.kind === "remove"
            ? `${words.shift(task.record)}, ${words.dates(task.record)}`
            : `${words.date(task.record.date, true)}: ${words.day(task.record)}`}
        </p>
      )}
      <section aria-label={t("correct.effect")} aria-live="polite" className="space-y-1.5">
        {effect()}
      </section>
      {refused()}
      {conflicted && !refusal && <Problem>{t("refusal.conflict")}</Problem>}
      {closed && <Problem>{t("panel.readOnly")}</Problem>}
      {sameAsSaved && !conflicted && !refusal && (
        <Problem>
          {t(isUnconfirmed(failed.error) ? "panel.unconfirmed" : "panel.saveFailed")}
        </Problem>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--color-border)] pt-3">
        <Button size="sm" isLoading={saving} disabled={saving || !ready} onClick={save}>
          {t("correct.save")}
        </Button>
        <Button intent="dismissive" size="sm" disabled={saving} onClick={onClose}>
          {t("correct.close")}
        </Button>
        {checked && !refusal && task.reason.trim() === "" && (
          <p className="text-xs text-[var(--color-text-muted)]">{t("correct.reasonMissing")}</p>
        )}
      </div>
    </div>
  );
}

function ShiftFields({
  person,
  task,
  shifts,
  refusedLastDay,
  onChange,
}: {
  person: ScheduledPerson;
  task: Extract<CorrectionTask, { kind: "shift" }>;
  shifts: ReturnType<typeof useAssignShifts>;
  refusedLastDay: string | null;
  onChange: (task: CorrectionTask) => void;
}) {
  const { t } = useTranslation(["shift-assignments", "organization"]);
  const words = useRecordWords();
  const { items, gone, unavailable } = shifts;
  if (unavailable) return unavailable;
  const { record } = task;
  // A Shift deleted since can still have its own dates corrected.
  const kept = gone && record?.shiftPublicId === task.shiftPublicId;
  const field = (end: "from" | "to") => (
    <DateField
      id={`correct-${end}`}
      label={t(`organization:shifts.when.${end}`)}
      description={t(`correct.pick.${end}`)}
      today={person.today}
      min={end === "to" ? task.from : undefined}
      // One that was forgotten is added to the past.
      max={end === "from" && !record ? addDays(person.today, -1) : undefined}
      value={task[end]}
      placeholder={end === "to" ? t("correct.noLastDay") : undefined}
      onChange={(value) => onChange({ ...task, [end]: value })}
    />
  );
  return (
    <>
      <ShiftChoice
        shifts={items}
        value={task.shiftPublicId}
        onChange={(shiftPublicId) => onChange({ ...task, shiftPublicId })}
        problem={gone && !kept ? t("panel.shiftGone") : null}
        disabled={false}
      />
      {kept && record && <p>{t("correct.deletedShift", { shift: words.shift(record) })}</p>}
      {field("from")}
      <div className="space-y-1">
        {field("to")}
        {refusedLastDay && <Problem>{refusedLastDay}</Problem>}
      </div>
    </>
  );
}

const dayKinds = ["onsite", "remote", "off"] as const;

function DayFields({
  task,
  onChange,
}: {
  task: Extract<CorrectionTask, { kind: "day" }>;
  onChange: (task: CorrectionTask) => void;
}) {
  const { t } = useTranslation("shift-assignments");
  const words = useShiftWords();
  return (
    <>
      <fieldset className="flex flex-wrap gap-x-4 gap-y-1">
        <legend className="mb-1.5 font-semibold">{t("correct.dayKind")}</legend>
        {dayKinds.map((kind) => (
          <label key={kind} className="flex cursor-pointer items-center gap-1.5">
            <input
              type="radio"
              name="correct-day-kind"
              className="accent-[var(--color-primary)]"
              checked={task.dayKind === kind}
              onChange={() =>
                onChange({
                  ...task,
                  dayKind: kind,
                  periods: task.periods.length ? task.periods : [{ ...DAY_HOURS }],
                })
              }
            />
            {words.kind(kind)}
          </label>
        ))}
      </fieldset>
      {task.dayKind !== "off" && (
        <PeriodFields
          periods={task.periods}
          what={words.date(task.record.date, true)}
          onChange={(periods) => onChange({ ...task, periods })}
        />
      )}
    </>
  );
}

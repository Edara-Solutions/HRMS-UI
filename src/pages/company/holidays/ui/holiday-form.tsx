import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { classifyMutationFailure, OperationRefusal, useRecordRefusal } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName, nameLanguageOf, otherLanguage } from "@/shared/i18n";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { DatePicker } from "@/shared/ui/date-picker";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { LeaveGuard } from "@/shared/ui/leave-guard";
import { Textarea } from "@/shared/ui/textarea";

import {
  cancelPreviewQuery,
  correctionPreviewQuery,
  type Holiday,
  holidaysQuery,
  previewQuery,
} from "../api/holidays";
import { addDays, dayCount } from "../model/calendar";
import { fullDate, shortDate, weekdayDate } from "../model/format";
import {
  bodyOf,
  draftOf,
  type HolidayDraft,
  type HolidayProblems,
  isCorrection,
  isSameDraft,
  isUnsaved,
  NAME_LIMIT,
  problemsOf,
} from "../model/holiday-form";
import { VersionHistory } from "./correction-history";
import { isStacked } from "./day-cell";
import { refusalKey } from "./refusal";
import { type HolidayCommand, useHolidaySave } from "./use-holiday-save";
import { type HolidayBranchChoice, WhoFields } from "./who-fields";

/** How long after the last edit the server is asked how many would be told. */
const PREVIEW_DELAY = 500;
/** The server's limit on a reason. */
const REASON_LIMIT = 1000;

export interface HolidayPermissions {
  create: boolean;
  change: boolean;
  cancel: boolean;
  /** Both permissions a correction takes. */
  correct: boolean;
}

interface HolidayFormProps {
  identity: string;
  year: number;
  today: string;
  /** Null while a new holiday is written. */
  publicId: string | null;
  /** The holiday as it was when opened or last read again before a save. */
  seen: Holiday | null;
  /** As the list has it now; undefined once it is gone. */
  current: Holiday | undefined;
  /** The records corrections replaced or removed. */
  earlier: readonly Holiday[];
  draft: HolidayDraft;
  /** What the form opened with; null for a new holiday. */
  opened: HolidayDraft | null;
  /** Null when Branches may not be viewed. */
  branches: readonly HolidayBranchChoice[] | null;
  allowed: HolidayPermissions;
  onDraft: (change: Partial<HolidayDraft>) => void;
  onSeen: (holiday: Holiday) => void;
  onClose: () => void;
  onSaved: (command: HolidayCommand) => void;
}

function refusalMessage(error: unknown) {
  const outcome = classifyMutationFailure(error);
  if (error instanceof OperationRefusal) {
    const named = refusalKey(
      error.code,
      outcome.kind === "invalid"
        ? error.invalidParams.map((path) => path.split("/").at(-1) ?? "")
        : [],
    );
    if (named) return named;
    if (error.status === 404) return "error.missing";
  }
  return `outcome.${outcome.kind}`;
}

const problemKey = (problems: HolidayProblems, field: keyof HolidayProblems) => {
  const code = problems[field];
  if (!code) return undefined;
  if (field === "name") return "error.name";
  if (field === "branches") return "error.branches";
  if (code === "required") return `error.${field}Required`;
  if (code === "past") return `error.${field}Past`;
  return `error.${code}`;
};

export function HolidayForm({
  identity,
  year,
  today,
  publicId,
  seen,
  current,
  earlier,
  draft,
  opened,
  branches,
  allowed,
  onDraft,
  onSeen,
  onClose,
  onSaved,
}: HolidayFormProps) {
  const { t } = useTranslation(["holidays", "organization", "common"]);
  const locale = usePreferencesStore((state) => state.locale);
  const queryClient = useQueryClient();
  const [attempted, setAttempted] = useState(false);
  const [secondAsked, setSecondAsked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  // Apart from the draft, so that a removal not made leaves nothing unsaved.
  const [removalReason, setRemovalReason] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const failureRef = useRef<HTMLParagraphElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);

  const over = current !== undefined && current.endsOn < today;
  const running = current !== undefined && !over && current.startsOn < today;
  const stored = current ?? seen;
  const corrects = allowed.correct;
  const writable = publicId
    ? current !== undefined && (corrects || (allowed.change && current.canChange))
    : allowed.create || corrects;
  const correction = corrects && isCorrection(draft, stored ? draftOf(stored) : null, today);
  /** A started holiday keeps everything but its last day, unless it is corrected. */
  const lastDayOnly = running && !corrects;
  const problems = problemsOf(draft, today, running, corrects);
  const reasonMissing = draft.reason.trim() === "";
  // A new holiday today or later takes the permission to add; a correction does not.
  const notAdder = publicId === null && !allowed.create && !correction;
  const replaced = publicId !== null && earlier.some((record) => record.publicId === publicId);
  const shown = attempted ? problems : {};

  const { mutation, send, sending } = useHolidaySave({
    identity,
    async check() {
      const { items } = await queryClient.fetchQuery({
        ...holidaysQuery(identity, year),
        staleTime: 0,
      });
      const fresh = items.find((holiday) => holiday.publicId === publicId);
      if (!fresh) return false;
      if (seen && !isSameDraft(draftOf(fresh), draftOf(seen))) {
        onSeen(fresh);
        return false;
      }
      return true;
    },
    onSaved,
  });
  const saving = mutation.isPending;
  // A command stopped because the holiday changed or went has saved nothing.
  const saved = mutation.data === "saved";

  // The form sits apart from the day that opened it, so the focus moves to it. On a narrow
  // screen it is above the calendar and has to be scrolled to as well.
  useEffect(() => {
    const landing = publicId ? titleRef.current : nameRef.current;
    landing?.focus({ preventScroll: true });
    if (isStacked()) titleRef.current?.scrollIntoView?.({ block: "start" });
  }, [publicId]);
  useEffect(() => {
    if (mutation.error) failureRef.current?.focus();
  }, [mutation.error]);
  // What stopped a command is told by the notice, which takes the focus.
  useEffect(() => {
    if (mutation.data === "stopped") noticeRef.current?.focus();
  }, [mutation.data]);

  const changed = opened === null || !isSameDraft(draft, opened);
  const moved =
    current !== undefined &&
    (current.startsOn !== draft.startsOn || current.endsOn !== draft.endsOn);
  // The count depends on the days and whom they cover. A stored holiday keeps its names, as a
  // started one may not be renamed; a new one is counted before it has a name.
  const counted = {
    ...bodyOf(draft),
    name: stored?.name ?? "Holiday",
    secondName: stored?.secondName ?? null,
  };
  const countable =
    writable &&
    !notAdder &&
    changed &&
    !problems.startsOn &&
    !problems.endsOn &&
    !problems.branches;
  const asked = countable
    ? JSON.stringify([correction, correction ? publicId : null, counted])
    : "";
  const settled = useDebouncedValue(asked, PREVIEW_DELAY);
  const {
    data: preview,
    error: previewError,
    isError: previewFailed,
  } = useQuery({
    ...previewQuery(identity, publicId, counted),
    enabled: countable && !correction && settled === asked,
  });
  useRecordRefusal(previewError);
  const {
    data: correctionCount,
    error: correctionError,
    isError: correctionFailed,
  } = useQuery({
    ...correctionPreviewQuery(identity, {
      ...(publicId && { replacesPublicId: publicId }),
      holiday: counted,
    }),
    enabled: countable && correction && settled === asked,
  });
  useRecordRefusal(correctionError);
  const {
    data: removalCount,
    error: removalError,
    isError: removalFailed,
  } = useQuery({
    ...correctionPreviewQuery(identity, { replacesPublicId: publicId ?? "" }),
    enabled: removing && publicId !== null,
  });
  useRecordRefusal(removalError);

  const {
    data: cancelPreview,
    error: cancelPreviewError,
    isError: cancelPreviewFailed,
  } = useQuery({
    ...cancelPreviewQuery(identity, publicId ?? ""),
    enabled: confirming && publicId !== null,
  });
  useRecordRefusal(cancelPreviewError);

  const language = otherLanguage(draft.name.trim() ? nameLanguageOf(draft.name) : locale);
  const secondShown = secondAsked || draft.secondName !== "" || Boolean(shown.secondName);
  const title = current
    ? entryName(current, locale)
    : (seen && entryName(seen, locale)) || t("newTitle");
  const goneElsewhere = publicId !== null && current === undefined && !saving && !saved;
  const changedElsewhere =
    opened !== null && current !== undefined && !saving && !isSameDraft(draftOf(current), opened);

  // Held branches that are no longer listed still have to be seen to be taken away.
  const listed = new Set(branches?.map((branch) => branch.publicId));
  const choices = [
    ...(branches ?? []),
    ...(current?.branches ?? []).filter((branch) => !listed.has(branch.publicId)),
  ].filter((branch) => !branch.deleted || draft.branches.includes(branch.publicId));

  function submit(event: FormEvent) {
    event.preventDefault();
    if (sending() || !writable || notAdder) return;
    setAttempted(true);
    const wrong = (["name", "secondName", "startsOn", "endsOn", "branches"] as const).find(
      (field) => problems[field],
    );
    if (wrong || (correction && reasonMissing)) {
      document.getElementById(`holiday-${wrong ?? "reason"}`)?.focus();
      return;
    }
    const body = bodyOf(draft);
    if (correction)
      send({
        kind: "correct",
        body: {
          ...(publicId && { replacesPublicId: publicId }),
          holiday: body,
          reason: draft.reason.trim(),
        },
      });
    else send(publicId ? { kind: "change", publicId, body } : { kind: "add", body });
  }

  const error = (field: keyof HolidayProblems) => {
    const key = problemKey(shown, field);
    return (
      key && (
        <p
          id={`holiday-${field}-error`}
          role="alert"
          className="text-xs text-[var(--color-danger)]"
        >
          {t(key)}
        </p>
      )
    );
  };
  const invalid = (field: keyof HolidayProblems) => ({
    "aria-invalid": Boolean(shown[field]),
    "aria-describedby": shown[field] ? `holiday-${field}-error` : undefined,
  });

  const nameField = (field: "name" | "secondName", label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`holiday-${field}`}>{label}</Label>
      <Input
        id={`holiday-${field}`}
        ref={field === "name" ? nameRef : undefined}
        className={field === "name" ? "h-[46px] text-base" : undefined}
        value={draft[field]}
        maxLength={NAME_LIMIT}
        dir={draft[field] ? "auto" : undefined}
        disabled={lastDayOnly}
        onChange={(event) => onDraft({ [field]: event.target.value })}
        {...invalid(field)}
      />
      {error(field)}
    </div>
  );

  const dateField = (field: "startsOn" | "endsOn", label: string) => (
    <div className="space-y-1.5">
      <span className="block text-sm font-medium" aria-hidden="true">
        {label}
      </span>
      {field === "startsOn" && lastDayOnly ? (
        <p className="flex h-9 items-center text-sm text-[var(--color-text-muted)]">
          <span className="sr-only">{label} </span>
          {shortDate(draft.startsOn, locale)}
        </p>
      ) : (
        <DatePicker
          id={`holiday-${field}`}
          value={draft[field] || undefined}
          onChange={(value) => onDraft({ [field]: value ?? "" })}
          today={today}
          min={
            field === "endsOn" && (corrects || draft.startsOn > today)
              ? draft.startsOn || undefined
              : corrects
                ? undefined
                : today
          }
          locale={locale}
          numberingSystem="latn"
          weekStartsOn={0}
          messageSpace={false}
          text={{
            description: label,
            placeholder: t("chooseDate"),
            previousMonth: t("common:datePicker.previousMonth"),
            nextMonth: t("common:datePicker.nextMonth"),
            clear: t("common:datePicker.clear"),
            cancel: t("common:datePicker.cancel"),
            apply: t("common:datePicker.apply"),
          }}
        />
      )}
      {error(field)}
    </div>
  );

  const ordered = draft.startsOn !== "" && draft.endsOn >= draft.startsOn;
  const shift = (days: number) =>
    onDraft({ startsOn: addDays(draft.startsOn, days), endsOn: addDays(draft.endsOn, days) });
  const failure = mutation.error;

  return (
    <form
      noValidate
      aria-labelledby="holiday-form-title"
      onSubmit={submit}
      className="space-y-4 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200"
    >
      <LeaveGuard
        unsaved={() => isUnsaved(draft, opened) && !saved}
        saving={saving}
        words={{
          title: t("leave.title"),
          description: t("leave.description"),
          confirm: t("leave.confirm"),
          stay: t("leave.stay"),
          savingTitle: t("leave.savingTitle"),
          savingDescription: t("leave.savingDescription"),
          savingStay: t("leave.savingStay"),
        }}
      />
      <h2
        id="holiday-form-title"
        ref={titleRef}
        tabIndex={-1}
        className="scroll-mt-4 break-words text-lg font-semibold outline-none"
      >
        <bdi>{title}</bdi>
      </h2>
      {current?.addedByCorrection && (
        <div className="space-y-1">
          <Badge variant="warn">{t("corrected")}</Badge>
          <VersionHistory identity={identity} year={year} holiday={current} earlier={earlier} />
        </div>
      )}
      {publicId && over && !corrects && (
        <p className="text-sm text-[var(--color-text-muted)]">{t("over")}</p>
      )}
      {running && (
        <p className="text-sm text-[var(--color-text-muted)]">
          {t(corrects ? "runningCorrects" : "running")}
        </p>
      )}
      {publicId && !over && !allowed.change && !allowed.cancel && (
        <p className="text-sm text-[var(--color-text-muted)]">{t("viewOnly")}</p>
      )}
      {(changedElsewhere || goneElsewhere) && (
        <p ref={noticeRef} role="status" tabIndex={-1} className="text-sm">
          {t(replaced ? "error.corrected" : goneElsewhere ? "goneElsewhere" : "changedElsewhere")}
        </p>
      )}
      <fieldset disabled={saving || !writable} className="min-w-0 space-y-4">
        {nameField("name", t("field.name"))}
        {secondShown ? (
          nameField("secondName", t(`organization:names.field.${language}`))
        ) : (
          <Button
            variant="link"
            size="xs"
            leadingIcon={<Plus aria-hidden="true" size={13} />}
            disabled={lastDayOnly}
            onClick={() => setSecondAsked(true)}
          >
            {t(`organization:names.addName.${language}`)}
          </Button>
        )}
        <div className="space-y-3">
          {dateField("startsOn", t("field.first"))}
          {dateField("endsOn", t("field.last"))}
        </div>
        {publicId && writable && (!running || corrects) && ordered && (
          <div className="flex flex-wrap gap-2">
            <Button
              intent="action"
              size="sm"
              disabled={!corrects && draft.startsOn <= today}
              onClick={() => shift(-1)}
            >
              {t("earlier")}
            </Button>
            <Button intent="action" size="sm" onClick={() => shift(1)}>
              {t("later")}
            </Button>
          </div>
        )}
        <WhoFields
          id="holiday-branches"
          wholeCompany={draft.wholeCompany}
          selected={draft.branches}
          choices={branches === null ? null : choices}
          disabled={lastDayOnly}
          error={error("branches")}
          onChange={onDraft}
        />
      </fieldset>
      {correction && (
        <div className="space-y-3">
          <p role="status" className="text-sm font-medium">
            {t(publicId ? "correction.change" : "correction.add")}
          </p>
          <ReasonField
            id="holiday-reason"
            value={draft.reason}
            disabled={saving}
            missing={attempted && reasonMissing}
            onChange={(reason) => onDraft({ reason })}
          />
        </div>
      )}
      {notAdder && <p className="text-sm">{t("onlyCorrections")}</p>}
      <div className="space-y-1 text-sm text-[var(--color-text-muted)]">
        {ordered && (
          <p data-testid="holiday-span">
            {t("span", {
              from: weekdayDate(draft.startsOn, locale),
              to: weekdayDate(draft.endsOn, locale),
              days: t("days", { count: dayCount(draft.startsOn, draft.endsOn) }),
            })}
            {moved &&
              ` ${t("was", {
                dates:
                  current.startsOn === current.endsOn
                    ? shortDate(current.startsOn, locale)
                    : `${shortDate(current.startsOn, locale)} – ${shortDate(current.endsOn, locale)}`,
              })}`}
          </p>
        )}
        {countable && correction && (
          <p aria-live="polite">
            <CorrectionCount
              failed={correctionFailed}
              counts={settled === asked ? correctionCount?.notified : undefined}
            />
          </p>
        )}
        {countable && !correction && (
          <p aria-live="polite">
            {previewFailed ? (
              t("tellUnknown")
            ) : settled !== asked || !preview ? (
              t("tellWorking")
            ) : preview.notified === 0 ? (
              t("tellNone")
            ) : (
              <Trans
                t={t}
                i18nKey="tell"
                count={preview.notified}
                components={{ b: <strong className="text-[var(--color-text)]" /> }}
              />
            )}
          </p>
        )}
      </div>
      {failure && (
        <p
          ref={failureRef}
          role="alert"
          tabIndex={-1}
          className="text-sm text-[var(--color-danger)]"
        >
          {t(refusalMessage(failure))}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {writable && (
          <Button type="submit" isLoading={saving} disabled={!changed || notAdder}>
            {t(
              correction
                ? publicId
                  ? "save.correction"
                  : "save.addCorrection"
                : publicId
                  ? moved
                    ? "save.move"
                    : "save.change"
                  : "save.add",
            )}
          </Button>
        )}
        <Button intent="dismissive" disabled={saving} onClick={onClose}>
          {t(writable ? "close" : "dismiss")}
        </Button>
        {publicId && allowed.cancel && current?.canCancel && (
          <Button
            intent="destructive-trigger"
            className="ms-auto"
            disabled={saving}
            onClick={() => setConfirming(true)}
          >
            {t("cancel")}
          </Button>
        )}
        {publicId && corrects && current && current.startsOn < today && (
          <Button
            intent="destructive-trigger"
            className="ms-auto"
            disabled={saving}
            onClick={() => {
              setRemovalReason((typed) => typed || draft.reason);
              setRemoving(true);
            }}
          >
            {t("remove")}
          </Button>
        )}
      </div>
      {publicId && (
        <ConfirmDialog
          open={removing}
          title={t("removeAsk", { name: title })}
          description={t("removeNote")}
          confirmLabel={t("remove")}
          cancelLabel={t("cancelKeep")}
          confirmDisabled={removalReason.trim() === ""}
          onClose={() => {
            setRemovalReason("");
            setRemoving(false);
          }}
          onConfirm={() => {
            setRemoving(false);
            send({
              kind: "correct",
              body: { replacesPublicId: publicId, reason: removalReason.trim() },
            });
          }}
        >
          <div className="mt-3 space-y-3">
            <ReasonField
              id="holiday-remove-reason"
              value={removalReason}
              onChange={setRemovalReason}
            />
            <p className="text-sm">
              <CorrectionCount failed={removalFailed} counts={removalCount?.notified} />
            </p>
          </div>
        </ConfirmDialog>
      )}
      {publicId && (
        <ConfirmDialog
          open={confirming}
          title={t("cancelAsk", { name: title })}
          description={
            current
              ? current.startsOn === current.endsOn
                ? fullDate(current.startsOn, locale)
                : `${weekdayDate(current.startsOn, locale)} – ${weekdayDate(current.endsOn, locale)}`
              : ""
          }
          confirmLabel={t("cancel")}
          cancelLabel={t("cancelKeep")}
          onClose={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            send({ kind: "cancel", publicId });
          }}
        >
          <p className="text-sm">
            {cancelPreviewFailed ? (
              t("tellUnknown")
            ) : !cancelPreview ? (
              t("cancelWorking")
            ) : cancelPreview.notified === 0 ? (
              t("tellNone")
            ) : (
              <Trans
                t={t}
                i18nKey="tell"
                count={cancelPreview.notified}
                components={{ b: <strong /> }}
              />
            )}
          </p>
        </ConfirmDialog>
      )}
    </form>
  );
}

function ReasonField({
  id,
  value,
  disabled,
  missing = false,
  onChange,
}: {
  id: string;
  value: string;
  disabled?: boolean;
  missing?: boolean;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("holidays");
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t("reason")}</Label>
      <Textarea
        id={id}
        rows={2}
        maxLength={REASON_LIMIT}
        dir={value ? "auto" : undefined}
        aria-invalid={missing}
        aria-describedby={`${id}-hint`}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <p id={`${id}-hint`} className="text-xs text-[var(--color-text-muted)]">
        {t("reasonHint")}
      </p>
      {missing && (
        <p role="alert" className="text-xs text-[var(--color-danger)]">
          {t("error.reason")}
        </p>
      )}
    </div>
  );
}

function CorrectionCount({
  failed,
  counts,
}: {
  failed: boolean;
  counts: { employees: number; managers: number } | undefined;
}) {
  const { t } = useTranslation("holidays");
  if (failed) return t("tellUnknown");
  if (!counts) return t("tellWorking");
  const employees = counts.employees ? t("employees", { count: counts.employees }) : null;
  const managers = counts.managers ? t("managers", { count: counts.managers }) : null;
  if (employees && managers) return t("tellBoth", { employees, managers });
  const who = employees ?? managers;
  return who ? t("tellOne", { who }) : t("tellNone");
}

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";

import {
  AffectedPeople,
  changeDates,
  draftProblems,
  draftToDays,
  Problem,
  readRefusedFields,
  type Repeats,
  type ShiftDraft,
  useSendOnce,
  useShiftWords,
  type When,
  WhenFields,
} from "@/features/company-shifts";
import {
  classifyMutationFailure,
  useCompanyAccess,
  useCompanyMutationRecovery,
} from "@/shared/api";
import { addDays } from "@/shared/lib/date-edge";
import { Button } from "@/shared/ui/button";

import { refusedShiftFields, type Shift } from "../api/company-shifts";
import {
  changeShiftHours,
  clashingPeople,
  isHoursConflict,
  refreshShiftHours,
} from "../api/shift-hours";
import { firstClash, newShortRests, previewLine, startingInside } from "../model/hours-effect";
import { type HoursList, listedOn, listedPeriods } from "../model/hours-over-time";
import { draftFromSaved } from "../model/saved-draft";
import { useShiftDraft } from "../model/use-shift-draft";
import { About } from "./about";
import { DraftWeek } from "./draft-week";
import { keepEnter } from "./keep-enter";
import { LeaveGuard } from "./leave-guard";
import { ShiftFields } from "./shift-fields";
import { useChangePreview } from "./use-change-preview";
import { useDraftProblems } from "./use-draft-problems";
import { useMeetingWords } from "./use-meeting-words";
import { type Effect, WhatWillHappen } from "./what-will-happen";

interface ChangeHoursFormProps {
  shift: Shift;
  list: HoursList;
  /** When the hours above were read, so that each reading asks again. */
  listReadAt: number;
  /** The Company's day. */
  today: string;
  /** Reads the day anew, so that a save is never made for yesterday. */
  readToday: () => string;
  onSaved: () => void;
  onCancel: () => void;
}

const focusProblem = (form: HTMLFormElement | null) =>
  form?.querySelector<HTMLElement>("[data-problem]")?.focus();

function filled(list: HoursList, date: string, repeats: Repeats) {
  const { days, worksOnHolidays } = listedOn(list, date);
  return draftFromSaved({ days, repeats, worksOnHolidays });
}

/** What would be sent for the draft on these dates. */
const changeOf = (draft: ShiftDraft, dates: ReturnType<typeof changeDates>["dates"]) =>
  dates ? { ...dates, days: draftToDays(draft), worksOnHolidays: draft.worksOnHolidays } : null;

/** New hours for a saved Shift from a chosen date, starting from the hours that apply then. */
export function ChangeHoursForm(props: ChangeHoursFormProps) {
  const { shift, list, listReadAt, today, readToday, onSaved, onCancel } = props;
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  const meeting = useMeetingWords();
  const access = useCompanyAccess();
  const recover = useCompanyMutationRecovery();
  const queryClient = useQueryClient();
  const identity = access.user?.publicId ?? "";
  const { publicId, repeats } = shift;
  const form = useShiftDraft(() => filled(list, today, repeats));
  const { draft } = form;
  const [when, setWhen] = useState<When>({ kind: "today" });
  const [submitted, setSubmitted] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  /** The hours could not be read before saving, so nothing was sent. */
  const [unread, setUnread] = useState(false);
  const saved = useRef(false);
  const save = access.availability("POST /api/v1/company/shifts/{shiftPublicId}/hours");

  const read = changeDates(when, today);
  const { startsOn, endsOn } = read.dates ?? {};

  const change = useMemo(
    () => changeOf(draft, startsOn ? { startsOn, ...(endsOn && { endsOn }) } : undefined),
    [draft, startsOn, endsOn],
  );

  const found = draftProblems(draft);
  const ready = found.hoursFit && !found.noWork && change !== null;
  const { preview, readChange, answered, retrying, retry, changedElsewhere } = useChangePreview(
    publicId,
    list,
    listReadAt,
    change,
    ready,
  );

  const mutation = useMutation({
    retry: false,
    // Someone else may have changed the hours since the preview, so they are read again first.
    mutationFn: async (variables: Parameters<typeof changeShiftHours>[0]) => {
      try {
        if (await readChange()) {
          return "changed";
        }
      } catch (error) {
        setUnread(true);
        throw error;
      }
      await changeShiftHours(variables);
      return "saved";
    },
    onSuccess: (result) => {
      saved.current = result === "saved";
    },
    onError: recover,
    // The form stays locked until what the save may have changed is read again.
    onSettled: async (result) => {
      await refreshShiftHours(queryClient, identity, publicId);
      if (result === "saved") {
        onSaved();
      }
    },
  });

  const once = useSendOnce(mutation.mutateAsync);

  // A refusal is about what was sent, and is over once that is changed.
  const sent = JSON.stringify(mutation.variables?.body) === JSON.stringify(change);
  const error = sent && mutation.error ? mutation.error : answered ? preview.error : null;
  // An overlap is about other people's days, so it marks no field of the form.
  const affected = clashingPeople(error);
  const refused = readRefusedFields(affected ? [] : refusedShiftFields(error));
  const inside = isHoursConflict(error) && change ? startingInside(list.items, change) : undefined;
  const nightRefused = refused.startsOn || refused.endsOn || refused.week;
  // Only a week's nights can be placed on dates.
  const clash =
    nightRefused && change && repeats === "week"
      ? firstClash(list.items, change, today)
      : undefined;
  /** A night is named only beside the date where it is found. */
  const refusedDate = (date: string | undefined) =>
    clash && clash.date === date ? meeting.clash(clash) : t("shifts.when.refused");
  const dayAfter = change?.endsOn && addDays(change.endsOn, 1);
  const refusedDates = {
    from: refused.startsOn ? refusedDate(change?.startsOn) : null,
    to: refused.endsOn
      ? refusedDate(dayAfter)
      : inside
        ? t("shifts.when.inside", { date: words.date(inside) })
        : null,
  };
  const checked = useDraftProblems(form, found, {
    days: refused.days,
    week: refused.week && repeats === "rotation",
  });

  const marked =
    affected !== undefined || nightRefused || refused.days.length > 0 || inside !== undefined;
  const askAgain = mutation.data === "changed";
  function outcome(error: unknown) {
    const { kind } = classifyMutationFailure(error);
    // Nothing was sent, so there is nothing to be uncertain about.
    return unread && kind === "uncertain"
      ? t("shifts.hours.notChecked")
      : t(`shifts.outcome.${kind}`);
  }
  const failure = !(sent && mutation.error)
    ? null
    : isHoursConflict(mutation.error)
      ? t("shifts.hours.notSaved")
      : marked
        ? null
        : outcome(mutation.error);

  const rests =
    answered && repeats === "week" && preview.data && change
      ? newShortRests(
          listedPeriods(list),
          previewLine(list, preview.data.periods, change) ?? listedPeriods(list),
          today,
        )
      : [];

  const somethingMarked =
    !found.hoursFit ||
    found.noWork ||
    [read.from, read.to].some((problem) => problem && (submitted || problem.code !== "missing"));
  const effect: Effect = !ready
    ? { kind: somethingMarked ? "waiting" : "dates" }
    : marked
      ? { kind: "waiting" }
      : !answered || preview.isFetching
        ? { kind: "working", retrying }
        : preview.data
          ? {
              kind: "known",
              preview: preview.data.periods,
              added: change,
              employeesAffected: preview.data.employeesAffected,
              notified: preview.data.notified,
            }
          : { kind: "unknown" };

  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>("[data-when]")?.focus();
  }, []);
  // The locked form lost focus; it can take it again once the save is over.
  useEffect(() => {
    if (mutation.isError) {
      focusProblem(formRef.current);
    }
  }, [mutation.isError]);

  /** Until something is typed the form shows the hours of the first day chosen. */
  function takeHours(read: HoursList, from: string | undefined) {
    if (!from || from < today || form.dirty) {
      return;
    }
    const then = filled(read, from, repeats);
    if (JSON.stringify(then) !== JSON.stringify(draft)) {
      form.load(then);
    }
  }
  const firstDay = (chosen: When) => (chosen.kind === "today" ? today : chosen.from);

  function choose(next: When) {
    setWhen(next);
    takeHours(list, firstDay(next));
  }
  // Another person's change reaches a form that nothing has been typed in.
  const follow = useEffectEvent((read: HoursList) => takeHours(read, firstDay(when) ?? today));
  useEffect(() => follow(list), [list]);
  useEffect(() => {
    if (askAgain) {
      noticeRef.current?.focus();
    }
  }, [askAgain]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (save.state !== "enabled" || once.sending()) {
      return;
    }
    let day = today;
    // Drawn at once, so that a date the day has passed is there to take focus.
    flushSync(() => {
      day = readToday();
      setSubmitted(true);
      setUnread(false);
      mutation.reset();
    });
    const body = changeOf(draft, changeDates(when, day).dates);
    if (!found.hoursFit || found.noWork || !body) {
      focusProblem(formRef.current);
    } else {
      once.send({ shiftPublicId: publicId, body });
    }
  }

  return (
    <form
      ref={formRef}
      noValidate
      aria-label={t("shifts.hours.change")}
      onSubmit={submit}
      onKeyDown={(event) => keepEnter(event)}
      className="space-y-6"
    >
      {/* Outside the fieldset: older Chromium loses the day table's rows when it appears there. */}
      {(askAgain || (changedElsewhere && !mutation.isPending && !mutation.isSuccess)) && (
        <p ref={noticeRef} role="status" tabIndex={-1} className="text-sm">
          {t("shifts.hours.changedElsewhere")}
          {askAgain && ` ${t("shifts.hours.checkAgain")}`}
        </p>
      )}
      <fieldset disabled={mutation.isPending} className="min-w-0 space-y-6">
        <div className="grid items-start gap-6 xl:grid-cols-[19rem_minmax(0,1fr)]">
          <div className="space-y-5">
            <WhenFields
              idPrefix="hours"
              about={<About topic="when" name={t("shifts.when.title")} />}
              when={when}
              today={today}
              problems={read}
              refused={refusedDates}
              submitted={submitted}
              onChange={choose}
            />
            {refused.week && repeats === "week" && !refused.startsOn && !refused.endsOn && (
              <Problem>{meeting.clash(clash)}</Problem>
            )}
            <ShiftFields
              form={form}
              usualProblem={checked.usualProblem}
              nightProblem={checked.nightProblem}
              badCount={checked.found.badCount}
              badTotal={checked.found.badTotal}
            />
            <p className="text-xs text-[var(--color-text-muted)]">{t("shifts.will.faint")}</p>
          </div>
          <div className="min-w-0 space-y-3">
            <DraftWeek
              form={form}
              checked={checked}
              before={listedOn(list, startsOn ?? today).days}
            >
              {rests.map((rest) => (
                <p
                  key={rest.date}
                  role="status"
                  className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-2)] px-3 py-2 text-sm"
                >
                  {meeting.shortRest(rest)}
                </p>
              ))}
            </DraftWeek>
            <section
              aria-labelledby="what-will-happen"
              aria-busy={effect.kind === "working"}
              className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--color-primary)] bg-[var(--color-surface)] p-4 text-sm"
            >
              <h3 id="what-will-happen" className="font-semibold">
                {t("shifts.will.title")}
              </h3>
              {/* Stays while its content changes, so each answer is announced. */}
              <div aria-live="polite">
                <WhatWillHappen
                  list={list}
                  effect={effect}
                  repeats={repeats}
                  today={today}
                  onRetry={retry}
                />
              </div>
              {affected && (
                <AffectedPeople people={affected} wayOn={t("shifts.clash.wayOn.hours")} />
              )}
              {failure && (
                <p role="alert" data-problem tabIndex={-1}>
                  {failure}
                </p>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="submit"
                  intent="cta"
                  isLoading={mutation.isPending}
                  disabled={save.state !== "enabled"}
                >
                  {t("shifts.hours.save")}
                </Button>
                <Button intent="dismissive" onClick={onCancel}>
                  {t("state.cancel")}
                </Button>
              </div>
            </section>
          </div>
        </div>
      </fieldset>
      <LeaveGuard
        unsaved={() => (form.dirty || when.kind !== "today") && !saved.current}
        saving={mutation.isPending}
      />
    </form>
  );
}

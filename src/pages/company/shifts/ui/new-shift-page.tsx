import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";

import { companyShiftsQuery } from "@/features/company-shifts";
import {
  classifyMutationFailure,
  useCompanyAccess,
  useCompanyMutationRecovery,
} from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { CompanyAccessNotice } from "@/shared/ui/company-access-notice";

import {
  companyShiftQuery,
  createShift,
  isNameInUse,
  refusedShiftFields,
} from "../api/company-shifts";
import { type DayProblem, draftProblems, readRefusedFields } from "../model/shift-week";
import { useShiftDraft } from "../model/use-shift-draft";
import { BackToShifts } from "./back-to-shifts";
import { ClockChoice } from "./clock-choice";
import { DraftDays } from "./draft-days";
import { LeaveGuard } from "./leave-guard";
import { Problem } from "./problem";
import { RotationPreview } from "./rotation-preview";
import { ShiftFields } from "./shift-fields";
import { useShiftWords } from "./use-shift-words";

/** Focuses the refused name, or else the first thing said to be wrong. */
function focusProblem(form: HTMLFormElement | null) {
  form?.querySelector<HTMLElement>('#shift-name[aria-invalid="true"], [data-problem]')?.focus();
}

export function NewShiftPage() {
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  const access = useCompanyAccess();
  const recover = useCompanyMutationRecovery();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const identity = access.user?.publicId ?? "";
  const form = useShiftDraft();
  const { draft, days } = form;
  const [submitted, setSubmitted] = useState(false);
  // Kept here, so that a look at the week does not lose it.
  const [previewFrom, setPreviewFrom] = useState<string>();
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const saved = useRef(false);
  const create = access.availability("POST /api/v1/company/shifts");
  const mayRead =
    access.availability("GET /api/v1/company/shifts/{shiftPublicId}").state !== "hidden";

  const mutation = useMutation({
    retry: false,
    mutationFn: createShift,
    onSuccess: (created) => {
      if (!mayRead) {
        form.reset();
        setSubmitted(false);
        return;
      }
      saved.current = true;
      queryClient.setQueryData(companyShiftQuery(identity, created.publicId).queryKey, created);
    },
    onError: recover,
    // A save that answered with a failure may still have been made.
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: companyShiftsQuery(identity).queryKey }),
  });

  const signedIn = access.user !== undefined;
  useEffect(() => {
    if (signedIn) nameRef.current?.focus();
  }, [signedIn]);

  // The locked form lost focus; it can take it again once the save is over. Moving on from
  // here, not from the request, leaves alone someone who left while it was saving.
  const createdId = mutation.data?.publicId;
  useEffect(() => {
    if (mutation.isError) focusProblem(formRef.current);
    if (!mutation.isSuccess) return;
    if (!mayRead) nameRef.current?.focus();
    else if (createdId)
      void navigate({ to: "/company/shifts/$publicId", params: { publicId: createdId } });
  }, [mutation.isError, mutation.isSuccess, createdId, mayRead, navigate]);

  if (!access.user) return null;

  const { error, variables: sent } = mutation;
  const fields = readRefusedFields(refusedShiftFields(error));
  const nameInUse = isNameInUse(error);
  const nameRefused = (nameInUse || fields.name) && draft.name.trim() === sent?.name;
  const nameError = nameRefused
    ? t(nameInUse ? "shifts.duplicate" : "shifts.error.nameRefused")
    : submitted && !draft.name.trim()
      ? t("shifts.error.name")
      : null;

  const found = draftProblems(draft);
  const hoursRefused = JSON.stringify(sent?.days) === JSON.stringify(days) ? fields : null;
  /** The end of a night and the start of the day it runs into. */
  function boundary(day: number) {
    const [ending, starting] = [days[day], days[(day + 1) % days.length]];
    const end = ending && ending.kind !== "off" ? ending.periods.at(-1)?.end : undefined;
    const start = starting && starting.kind !== "off" ? starting.periods[0]?.start : undefined;
    return { end: words.time(end ?? ""), start: words.time(start ?? "") };
  }
  // A night is told with both days and the earliest start that works.
  function message({ day, code }: DayProblem) {
    if (code !== "night") return t(`shifts.problem.${code}`);
    return t("shifts.problem.night", {
      day: words.dayName(day, draft.repeats),
      next: words.dayName((day + 1) % days.length, draft.repeats),
      ...boundary(day),
    });
  }
  const problems: Partial<Record<number, string>> = {};
  for (const day of hoursRefused?.days ?? []) problems[day] = t("shifts.problem.refused");
  for (const problem of found.days) problems[problem.day] = message(problem);
  const hoursProblem = (problem: DayProblem | null) => {
    if (!problem) return null;
    if (problem.code !== "night") return t(`shifts.problem.${problem.code}`);
    return t("shifts.problem.usualNight", boundary(problem.day));
  };
  const hoursFit = found.countsFit && !found.usual && !found.night && found.days.length === 0;
  const daysProblem = found.noWork
    ? t("shifts.problem.noWork")
    : hoursRefused?.week
      ? t("shifts.problem.refused")
      : null;
  const aboutAField = nameInUse || fields.name || fields.week || fields.days.length > 0;
  const failure =
    error && !aboutAField ? t(`shifts.outcome.${classifyMutationFailure(error).kind}`) : null;

  function save(event: FormEvent) {
    event.preventDefault();
    if (create.state !== "enabled" || mutation.isPending) return;
    flushSync(() => {
      setSubmitted(true);
      mutation.reset();
    });
    const name = draft.name.trim();
    if (!name) nameRef.current?.focus();
    else if (found.noWork || !hoursFit) focusProblem(formRef.current);
    else {
      const { repeats, worksOnHolidays } = draft;
      mutation.mutate({ name, repeats, days, worksOnHolidays });
    }
  }

  // Enter in a time box or on the checkbox settles that control; only the name saves.
  function keepEnter(event: KeyboardEvent) {
    const { key, target } = event;
    if (key === "Enter" && target instanceof HTMLInputElement && target !== nameRef.current)
      event.preventDefault();
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {mayRead && <BackToShifts />}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="new-shift-title" className="text-2xl font-semibold tracking-tight">
          {t("shifts.new")}
        </h1>
        <ClockChoice />
      </header>
      {access.policy && <CompanyAccessNotice {...access.policy} />}
      {mutation.isSuccess && !form.dirty && (
        <p role="status" className="text-sm">
          {t("shifts.saved")}
        </p>
      )}
      {create.state === "hidden" ? (
        <p role="alert">{t("shifts.cannotAdd")}</p>
      ) : (
        <form
          ref={formRef}
          noValidate
          aria-labelledby="new-shift-title"
          onSubmit={save}
          onKeyDown={keepEnter}
        >
          <fieldset disabled={mutation.isPending} className="min-w-0 space-y-6">
            <div className="grid items-start gap-6 xl:grid-cols-[19rem_minmax(0,1fr)]">
              <ShiftFields
                form={form}
                nameRef={nameRef}
                nameError={nameError}
                usualProblem={hoursProblem(found.usual)}
                nightProblem={hoursProblem(found.night)}
                badCount={found.badCount}
                badTotal={found.badTotal}
              />
              <div className="min-w-0 space-y-3">
                <DraftDays
                  // Nothing stays open from the other kind of Shift or from the form just saved.
                  key={`${draft.repeats}-${form.resets}`}
                  form={form}
                  problems={problems}
                  wrong={{ usual: Boolean(found.usual), night: Boolean(found.night) }}
                  adviseRest={hoursFit}
                />
                {hoursFit && (draft.repeats === "week" || !found.noWork) && (
                  <p className="text-sm">{words.summary(days, draft.repeats)}</p>
                )}
                {daysProblem && <Problem className="text-sm">{daysProblem}</Problem>}
                {draft.repeats === "rotation" && days.length > 0 && (
                  <RotationPreview days={days} chosen={previewFrom} onChoose={setPreviewFrom} />
                )}
              </div>
            </div>
            <div className="space-y-2 border-t border-[var(--color-border)] pt-4">
              {failure && (
                <p role="alert" data-problem tabIndex={-1} className="text-sm">
                  {failure}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  intent="cta"
                  isLoading={mutation.isPending}
                  disabled={create.state !== "enabled"}
                >
                  {t("shifts.save")}
                </Button>
                {mayRead && (
                  <Button
                    intent="dismissive"
                    onClick={() => void navigate({ to: "/company/shifts" })}
                  >
                    {t("state.cancel")}
                  </Button>
                )}
              </div>
            </div>
          </fieldset>
        </form>
      )}
      <LeaveGuard unsaved={() => form.dirty && !saved.current} saving={mutation.isPending} />
    </div>
  );
}

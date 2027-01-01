import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { ClashExplanation, Problem, useSendOnce } from "@/features/company-shifts";
import {
  classifyMutationFailure,
  OperationRefusal,
  useCompanyAccess,
  useCompanyMutationRecovery,
  useRecordRefusal,
} from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { type PanelPlace, SidePanel } from "@/shared/ui/side-panel";

import { dayPreviewQuery, dayPreviewRoot, type DayWrite, writeDay } from "../api/day-change";
import type { ScheduleDay } from "../model/day";
import { changeOf, draftOf, drawnDay, stateOf } from "../model/draft";
import { DayEffect } from "./day-effect";
import { DayFields, type DayValues } from "./day-fields";
import { LineOfHours } from "./line-of-hours";
import { PreviewFailed } from "./preview-failed";
import { useDayWords } from "./use-day-words";

/** What the caller may do here. The server decides each request again. */
export interface DayRights {
  change: boolean;
  /** Past days, through a Schedule Correction. */
  correct: boolean;
}

interface DayPanelProps {
  person: { publicId: string; name: string; today: string; branch: { publicId: string } | null };
  /** The day as last read. */
  day: ScheduleDay;
  rights: DayRights;
  /** The way to the correction screen, offered on a past day to those who may correct. */
  correction?: ReactNode;
  /** Where the day is on the page, to float beside it. */
  at?: PanelPlace;
  /** Reads again whatever shows this person's days. */
  refresh: (publicId: string) => Promise<unknown>;
  /** What was done, once the days have been read again. */
  onDone: (done: "saved" | "undone") => void;
  onClose: () => void;
  onState: (state: { typed: boolean; saving: boolean }) => void;
}

/** One person's one day: what it is, and another it could be. */
export function DayPanel(props: DayPanelProps) {
  const { person, day, rights, correction, at, refresh, onDone, onClose, onState } = props;
  const { t } = useTranslation(["schedule", "shift-assignments"]);
  const words = useDayWords();
  const identity = useCompanyAccess().user?.publicId ?? "";
  const recover = useCompanyMutationRecovery();
  const queryClient = useQueryClient();
  const undoWords = useId();
  // Until something is entered the form is the day as last read, so another's change shows.
  const [entered, setEntered] = useState<{ values: DayValues; against: string } | null>(null);
  const draft = entered?.values ?? draftOf(day);

  const { publicId, name } = person;
  const past = day.date < person.today;
  const outside = day.kind === "outside-employment";
  const writable = rights.change && !past && !outside;
  const body = writable ? changeOf(day, draft) : null;
  const {
    data: previewed,
    error: previewError,
    isError: previewFailed,
    isFetching: checking,
    isSuccess: answered,
    refetch: checkAgain,
  } = useQuery({
    ...dayPreviewQuery(identity, publicId, body, stateOf(day)),
    enabled: body !== null,
  });

  const save = useMutation({
    retry: false,
    mutationFn: writeDay,
    onSuccess: async (_answer, write) => {
      await refresh(publicId);
      onDone("undo" in write ? "undone" : "saved");
    },
    // The day or the person may be what changed, so both are read again; what was typed stays.
    onError: async (error) => {
      await recover(error);
      await Promise.all([
        refresh(publicId),
        queryClient.invalidateQueries({ queryKey: dayPreviewRoot(identity) }),
      ]);
    },
  });
  const once = useSendOnce<DayWrite>(save.mutateAsync);
  const saving = save.isPending;
  useRecordRefusal(previewError);

  const typed = writable && entered !== null;
  useEffect(() => onState({ typed, saving }), [typed, saving, onState]);

  // A refused save is said until the next edit, and the fresh preview decides what can be saved.
  const refused = checking ? null : previewError;
  const error = save.error ?? refused;
  const refusal = error instanceof OperationRefusal ? error : null;
  const ready = body !== null && answered && !checking;

  function enter(values: DayValues) {
    if (save.isError) save.reset();
    const was = draftOf(day);
    // A day off has no hours, so what another choice left in the fields is not an entry.
    const same =
      (values.dayKind === "off" && was.dayKind === "off") ||
      JSON.stringify(values) === JSON.stringify(was);
    setEntered(same ? null : { values, against: entered?.against ?? stateOf(day) });
  }
  const undo = day.date > person.today ? day.records?.dayChangePublicId : null;

  function problem() {
    if (refusal?.clashes)
      return <ClashExplanation name={name} clashes={refusal.clashes} wayOn={t("change.wayOn")} />;
    if (refusal) {
      // The server refuses the date both for someone who has left and for a day that has just
      // become past, and its answer names the field alone.
      const dated = refusal.status === 422 && refusal.invalidParams.includes("/date");
      const known = { 404: "gone", 409: "conflict" }[refusal.status];
      const why = dated ? "dateRefused" : (known ?? "refused");
      return <Problem>{t(`change.${why}`, { name })}</Problem>;
    }
    if (!save.isError) return null;
    const unconfirmed = ["uncertain", "contract"].includes(
      classifyMutationFailure(save.error).kind,
    );
    return (
      <Problem>
        {t(
          unconfirmed
            ? "shift-assignments:panel.unconfirmed"
            : "shift-assignments:panel.saveFailed",
        )}
      </Problem>
    );
  }

  function effect() {
    if (body === null) return <p>{t("change.nothing")}</p>;
    if (refused instanceof OperationRefusal) return null;
    if (previewFailed)
      return <PreviewFailed error={previewError} onRetry={() => void checkAgain()} />;
    if (!previewed || checking)
      return (
        <p className="text-[var(--color-text-muted)]">{t("shift-assignments:panel.checking")}</p>
      );
    const { before, after, notified } = previewed;
    return (
      <DayEffect
        name={name}
        date={day.date}
        before={before}
        after={after}
        notified={notified}
        onsite={t("day.onsite")}
      />
    );
  }

  return (
    <SidePanel
      title={t("change.title", { name, date: words.fullDate(day.date) })}
      at={at}
      sheet
      saving={saving}
      closeLabel={t("shift-assignments:panel.close")}
      onClose={onClose}
    >
      <div className="space-y-3 text-[13px]">
        <p className="text-[var(--color-text-muted)]">
          {t("change.now", { what: words.describe(day, person.branch?.publicId).said })}
        </p>
        {outside ? (
          <p>{t("change.outside", { name })}</p>
        ) : past ? (
          <>
            <p>{t("change.past")}</p>
            {rights.correct ? correction : <p>{t("change.noCorrection")}</p>}
          </>
        ) : !rights.change ? (
          <p>{t("change.readOnly")}</p>
        ) : (
          <>
            <fieldset disabled={saving} className="min-w-0 space-y-3">
              <DayFields
                {...draft}
                legend={t("change.kind")}
                what={words.fullDate(day.date)}
                onsite={t("day.onsite")}
                onChange={enter}
              />
            </fieldset>
            <LineOfHours day={drawnDay(day, draft)} now={null} />
            {entered && stateOf(day) !== entered.against && !saving && (
              <Problem>{t("change.changedMeanwhile", { name })}</Problem>
            )}
            <section
              aria-label={t("shift-assignments:correct.effect")}
              aria-live="polite"
              className="space-y-1.5"
            >
              {effect()}
            </section>
            {problem()}
            {day.changed && day.date === person.today && <p>{t("change.todayStays")}</p>}
            {undo && (
              <p id={undoWords} className="text-[var(--color-text-muted)]">
                {t(typed ? "change.undoWaits" : "change.undoNotice")}
              </p>
            )}
            {/* Stays in sight while the form above it scrolls. */}
            <div
              data-bar="bottom"
              className="sticky -bottom-4 -mb-4 flex flex-wrap items-center gap-2 border-t border-[var(--color-border)] bg-[var(--color-surface)] py-3"
            >
              <Button
                size="sm"
                isLoading={saving}
                disabled={saving || !ready}
                onClick={() => body && once.send({ publicId, body })}
              >
                {t("change.save")}
              </Button>
              <Button intent="dismissive" size="sm" disabled={saving} onClick={onClose}>
                {t("change.close")}
              </Button>
              {undo && (
                <Button
                  intent="utility"
                  size="sm"
                  // An undo closes the form, and would take what was entered with it.
                  disabled={saving || typed}
                  aria-describedby={undoWords}
                  onClick={() => once.send({ publicId, undo })}
                >
                  {t("change.undo")}
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </SidePanel>
  );
}

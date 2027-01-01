import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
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
import { SidePanel } from "@/shared/ui/side-panel";

import { dayPreviewQuery, dayPreviewRoot, type DayWrite, writeDay } from "../api/day-change";
import type { ScheduleDay } from "../model/day";
import { changeOf, draftOf, stateOf } from "../model/draft";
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
  at?: { top: number; start: number };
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
  const [opened] = useState(() => ({ state: stateOf(day), draft: draftOf(day) }));
  const [draft, setDraft] = useState<DayValues>(opened.draft);

  const { publicId, name } = person;
  const past = day.date < person.today;
  const outside = day.kind === "outside-employment";
  const writable = rights.change && !past && !outside;
  const body = writable ? changeOf(day, draft) : null;
  const preview = useQuery({
    ...dayPreviewQuery(identity, publicId, body),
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
  useRecordRefusal(preview.error);

  const typed = writable && JSON.stringify(draft) !== JSON.stringify(opened.draft);
  useEffect(() => onState({ typed, saving }), [typed, saving, onState]);

  // A save's refusal stands while the form still asks for what was sent.
  const sent = save.variables;
  const stands =
    save.isError &&
    sent !== undefined &&
    ("undo" in sent || JSON.stringify(sent.body) === JSON.stringify(body));
  const error = stands ? save.error : preview.isFetching ? null : preview.error;
  const refusal = error instanceof OperationRefusal ? error : null;
  const ready = body !== null && preview.isSuccess && !preview.isFetching && !refusal;
  const undo = day.date > person.today ? day.records?.dayChangePublicId : null;

  function problem() {
    if (refusal?.clashes)
      return <ClashExplanation name={name} clashes={refusal.clashes} wayOn={t("change.wayOn")} />;
    if (refusal) {
      const why = refusal.status === 404 ? "gone" : refusal.status === 409 ? "conflict" : "refused";
      return <Problem>{t(`change.${why}`, { name })}</Problem>;
    }
    if (!stands) return null;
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
    if (refusal) return null;
    if (preview.isError)
      return <PreviewFailed error={preview.error} onRetry={() => void preview.refetch()} />;
    if (!preview.data || preview.isFetching)
      return (
        <p className="text-[var(--color-text-muted)]">{t("shift-assignments:panel.checking")}</p>
      );
    const { before, after, notified } = preview.data;
    return (
      <DayEffect name={name} date={day.date} before={before} after={after} notified={notified} />
    );
  }

  const drawn: ScheduleDay = {
    ...day,
    periods:
      draft.dayKind === "off"
        ? []
        : draft.periods.flatMap(({ start, end }, index) =>
            start && end
              ? {
                  start,
                  end,
                  startsNextDay: index > 0 && start < (draft.periods[0]?.start ?? ""),
                  endsNextDay: end <= start,
                  startsAt: `${index}`,
                  endsAt: `${index}`,
                  startMoved: false,
                  endMoved: false,
                }
              : [],
          ),
  };

  return (
    <SidePanel
      title={t("change.title", { name, date: words.fullDate(day.date) })}
      at={at}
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
                onChange={setDraft}
              />
            </fieldset>
            <LineOfHours day={drawn} now={null} />
            {stateOf(day) !== opened.state && !saving && (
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
            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--color-border)] pt-3">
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
                  disabled={saving}
                  onClick={() => once.send({ publicId, undo })}
                >
                  {t("change.undo")}
                </Button>
              )}
            </div>
            {day.changed && day.date === person.today && <p>{t("change.todayStays")}</p>}
          </>
        )}
      </div>
    </SidePanel>
  );
}

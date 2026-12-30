import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import { companyShiftsQuery, Problem, useShiftWords, WhenFields } from "@/features/company-shifts";
import { OperationRefusal, useCompanyAccess } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { Button } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";

import { assignmentPreviewQuery } from "../api/assign-shift";
import { readPerson } from "../api/people-schedules";
import {
  type AssignDraft,
  type AssignmentBody,
  effectOf,
  holdsForGood,
  isHiredLater,
  isOnBefore,
  isUnconfirmed,
  readDraft,
  readRefusal,
  type ScheduledPerson,
} from "../model/assignment";
import { CurrentWork } from "./current-work";
import { EffectSummary } from "./effect-summary";
import { PanelShell } from "./panel-shell";
import { ShiftChoice } from "./shift-choice";
import { useAssignGate } from "./use-assign-gate";

export interface SaveAttempt {
  body: AssignmentBody;
  error: unknown;
}

interface AssignPanelProps {
  person: ScheduledPerson;
  draft: AssignDraft;
  onChange: (draft: AssignDraft) => void;
  onSave: (body: AssignmentBody, shiftName: string) => void;
  onClose: () => void;
  saving: boolean;
  /** The last save, when it failed. */
  failed: SaveAttempt | null;
}

export function AssignPanel(props: AssignPanelProps) {
  const { person, draft, onChange, onSave, onClose, saving, failed } = props;
  const { t } = useTranslation(["shift-assignments", "organization"]);
  const words = useShiftWords();
  const locale = usePreferencesStore((state) => state.locale);
  const access = useCompanyAccess();
  const queryClient = useQueryClient();
  const identity = access.user?.publicId ?? "";
  const readsShifts = access.availability("GET /api/v1/company/shifts").state === "enabled";
  const operation = "POST /api/v1/company/users/{publicId}/shift-assignments";
  const assigns = access.availability(operation);
  const gate = useAssignGate(operation);
  const shifts = useQuery({ ...companyShiftsQuery(identity), enabled: readsShifts });
  const items = shifts.data?.items ?? [];
  const chosen = items.find((shift) => shift.publicId === draft.shiftPublicId);
  // Read again after a refused first day: their day may have turned, or they may have left.
  const reread = useMutation({ mutationFn: () => readPerson(person) });
  const read = reread.data?.person;
  const today = read && read.today > person.today ? read.today : person.today;
  const hireDate = read?.hireDate ?? person.hireDate;
  const { body, problems } = readDraft(draft, today);
  const preview = useQuery({
    ...assignmentPreviewQuery(identity, person.publicId, body),
    enabled: assigns.state === "enabled" && body !== null && chosen !== undefined,
  });

  // The save's answer counts while the form still asks for the same.
  const sameAsSaved = failed !== null && JSON.stringify(failed.body) === JSON.stringify(body);
  const error = sameAsSaved ? failed.error : preview.isFetching ? null : preview.error;
  const hasLeft = reread.data?.hasLeft ?? false;
  const refusal = body ? readRefusal(error, { today, hireDate }, body, hasLeft) : null;
  const refusedStart =
    error instanceof OperationRefusal &&
    error.code !== "WORK_PERIODS_CLASH" &&
    error.invalidParams.some((path) => path.replace(/^\//, "") === "startsOn")
      ? error
      : null;
  const { mutate: readAgain } = reread;
  useEffect(() => {
    if (refusedStart) readAgain();
  }, [refusedStart, readAgain]);
  // What is wrong with a first day is said once their day has been read again.
  const unsure = refusedStart !== null && !reread.isSuccess && !reread.isError;
  const gone = draft.shiftPublicId !== null && shifts.data !== undefined && chosen === undefined;

  // A Shift deleted meanwhile is found out by reading the Shifts again.
  const missing = refusal?.reason === "notFound";
  useEffect(() => {
    if (missing)
      void queryClient.invalidateQueries({ queryKey: companyShiftsQuery(identity).queryKey });
  }, [missing, identity, queryClient]);

  const said = (field: "from" | "to") =>
    refusal?.field === field && !unsure
      ? t(`refusal.${refusal.reason}`, { date: words.date(hireDate) })
      : null;
  const ready = body !== null && chosen !== undefined;
  const checked = ready && preview.isSuccess && !preview.isFetching;
  // After a conflict the change is previewed again, and can be saved once that has answered.
  const refused = refusal !== null && refusal.reason !== "conflict";
  const held = chosen !== undefined && holdsForGood(person, chosen);
  const changes = checked && effectOf(preview.data, body, held).kind !== "same";
  const rotation =
    !checked || chosen.repeats !== "rotation"
      ? undefined
      : isOnBefore(person, preview.data, body)
        ? "again"
        : "new";
  const title = t("panel.title", { name: person.name });
  const missingDate = problems.from?.code === "missing" || problems.to?.code === "missing";
  const missingPart = !chosen
    ? t("panel.shiftMissing")
    : missingDate
      ? t("organization:shifts.when.missing")
      : null;

  function form() {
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
    if (items.length === 0) return <p className="text-sm">{t("noShifts.hint")}</p>;
    return (
      <>
        <ShiftChoice
          shifts={items}
          value={draft.shiftPublicId}
          onChange={(shiftPublicId) => onChange({ ...draft, shiftPublicId })}
          problem={gone ? t("panel.shiftGone") : null}
          disabled={saving}
        />
        <fieldset disabled={saving} className="min-w-0">
          <WhenFields
            idPrefix="assign"
            when={draft.when}
            today={today}
            problems={problems}
            refused={{ from: said("from"), to: said("to") }}
            // What is missing is said under Save, which waits for it.
            submitted={false}
            onChange={(when) => onChange({ ...draft, when })}
            pick={{ from: t("panel.fromPick"), to: t("panel.toPick") }}
          />
        </fieldset>
        {ready && !refused && (
          <section
            aria-label={t("panel.what")}
            aria-live="polite"
            className="space-y-1.5 text-[13px]"
          >
            {preview.isError && !preview.isFetching ? (
              <>
                <p>{t("panel.checkFailed")}</p>
                <Button intent="action" size="sm" onClick={() => void preview.refetch()}>
                  {t("list.retry")}
                </Button>
              </>
            ) : checked ? (
              <EffectSummary
                name={person.name}
                shift={entryName(chosen, locale)}
                body={body}
                preview={preview.data}
                held={held}
                rotation={rotation}
              />
            ) : (
              <p className="text-[var(--color-text-muted)]">{t("panel.checking")}</p>
            )}
          </section>
        )}
        {refusal?.field === "form" && !gone && <Problem>{t(`refusal.${refusal.reason}`)}</Problem>}
        {sameAsSaved && !refusal && (
          <Problem>
            {t(isUnconfirmed(failed.error) ? "panel.unconfirmed" : "panel.saveFailed")}
          </Problem>
        )}
        <div className="space-y-1.5 border-t border-[var(--color-border)] pt-3">
          <Button
            size="block"
            isLoading={saving}
            disabled={saving || !changes || refused}
            onClick={() => ready && onSave(body, entryName(chosen, locale))}
          >
            {t("panel.save")}
          </Button>
          {missingPart && <p className="text-xs text-[var(--color-text-muted)]">{missingPart}</p>}
        </div>
      </>
    );
  }

  return (
    <PanelShell title={title} saving={saving} onClose={onClose}>
      <div className="text-[13px] text-[var(--color-text-muted)]">
        {!isHiredLater(person) && <span>{t("panel.now")}: </span>}
        <CurrentWork person={person} />
      </div>
      {form()}
    </PanelShell>
  );
}

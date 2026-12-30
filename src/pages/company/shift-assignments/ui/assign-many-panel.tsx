import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Problem, useShiftWords, WhenFields } from "@/features/company-shifts";
import { useCompanyAccess, useRecordRefusal } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { Button } from "@/shared/ui/button";

import { bulkPreviewQuery } from "../api/assign-shift";
import {
  type AssignDraft,
  isUnconfirmed,
  readDraft,
  type ScheduledPerson,
} from "../model/assignment";
import { type BulkBody, bulkLimit, latestToday, readBulkRefusal } from "../model/bulk";
import { RefusedList } from "./bulk-summary";
import { PanelShell } from "./panel-shell";
import { PreviewFailed } from "./preview-failed";
import { SaveBar } from "./save-bar";
import { ShiftChoice } from "./shift-choice";
import { useAssignShifts, useReadShiftsAgain } from "./use-assign-shifts";

export interface BulkAttempt {
  body: BulkBody;
  error: unknown;
}

export interface BulkSave {
  body: BulkBody;
  shift: string;
  people: ScheduledPerson[];
}

interface AssignManyPanelProps {
  people: ScheduledPerson[];
  companyToday: string;
  draft: AssignDraft;
  onChange: (draft: AssignDraft) => void;
  onLeaveOut: (person: ScheduledPerson) => void;
  onSave: (save: BulkSave) => void;
  onClose: () => void;
  saving: boolean;
  /** The last save, when it failed. */
  failed: BulkAttempt | null;
}

export function AssignManyPanel(props: AssignManyPanelProps) {
  const { people, draft, onChange, onSave, onClose, saving, failed } = props;
  const { t } = useTranslation(["shift-assignments", "organization"]);
  const words = useShiftWords();
  const locale = usePreferencesStore((state) => state.locale);
  const identity = useCompanyAccess().user?.publicId ?? "";
  const { items, chosen, gone, unavailable } = useAssignShifts(
    "POST /api/v1/company/shift-assignments/bulk",
    draft.shiftPublicId,
  );
  // The latest day among those chosen, so that it has passed for none of them.
  const today = latestToday(people, "") || props.companyToday;
  const { body: dates, problems } = readDraft(draft, today);
  const tooMany = people.length > bulkLimit;
  const body =
    dates && chosen && people.length > 0 && !tooMany
      ? { ...dates, userPublicIds: people.map((person) => person.publicId) }
      : null;
  const preview = useQuery({
    ...bulkPreviewQuery(identity, body),
    enabled: body !== null,
  });
  useRecordRefusal(preview.error);

  // The save's answer counts while the form still asks for the same.
  const sameAsSaved = failed !== null && JSON.stringify(failed.body) === JSON.stringify(body);
  const previewRefusal = preview.isFetching ? null : readBulkRefusal(preview.error);
  const refusal = (sameAsSaved ? readBulkRefusal(failed.error) : null) ?? previewRefusal;
  const checked = body !== null && preview.isSuccess && !preview.isFetching;
  const assigned = checked ? preview.data.assigned.length : 0;

  useReadShiftsAgain(refusal === "notFound");

  // Leaving someone out takes their button away, so the focus goes on to the next.
  // Drawn only while open: hundreds of names would slow everything else in the panel.
  const [whoOpen, setWhoOpen] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const summaryRef = useRef<HTMLElement>(null);
  const noneRef = useRef<HTMLParagraphElement>(null);
  const leftOutAt = useRef<number | null>(null);
  useEffect(() => {
    const at = leftOutAt.current;
    if (at === null) return;
    leftOutAt.current = null;
    const next = listRef.current?.querySelectorAll("button")[at];
    (next ?? summaryRef.current ?? noneRef.current)?.focus();
  }, [people.length]);

  const title = t("many.title", { count: people.length });
  function told({ employees, managers }: { employees: number; managers: number }) {
    const values = {
      people: t("many.people", { count: employees }),
      managers: t("many.managers", { count: managers }),
    };
    if (employees && managers) return t("many.told.both", values);
    if (employees) return t("many.told.employees", values);
    return managers ? t("many.told.managers", values) : t("told.none");
  }

  function effect() {
    if (!chosen || !dates) return null;
    if (!checked)
      return preview.isError && !preview.isFetching ? (
        <PreviewFailed error={preview.error} onRetry={() => void preview.refetch()} />
      ) : (
        <p className="text-[var(--color-text-muted)]">{t("panel.checking")}</p>
      );
    const { unchanged, notAssigned, notified } = preview.data;
    const shift = entryName(chosen, locale);
    return (
      <>
        <p className="font-semibold">
          {assigned ? t("many.will", { count: assigned, shift }) : t("many.nobody")}
        </p>
        {unchanged.length > 0 && <p>{t("many.already", { count: unchanged.length })}</p>}
        <RefusedList
          refused={notAssigned}
          people={new Map(people.map((person) => [person.publicId, person]))}
        />
        {assigned > 0 && chosen.repeats === "rotation" && (
          <p>{t("effect.rotation", { date: words.date(dates.startsOn) })}</p>
        )}
        {assigned > 0 && dates.endsOn && (
          <p>{t("many.returns", { date: words.date(dates.endsOn) })}</p>
        )}
        <p className="text-[var(--color-text-muted)]">{told(notified)}</p>
      </>
    );
  }

  function form() {
    if (unavailable) return unavailable;
    return (
      <>
        <ShiftChoice
          shifts={items}
          value={draft.shiftPublicId}
          onChange={(shiftPublicId) => onChange({ ...draft, shiftPublicId })}
          problem={gone ? t("panel.shiftGone") : null}
          disabled={saving}
        />
        <fieldset disabled={saving} className="min-w-0 space-y-1.5">
          <WhenFields
            idPrefix="assign-many"
            when={draft.when}
            today={today}
            problems={problems}
            refused={{ from: refusal === "date" ? t("refusal.date") : null, to: null }}
            submitted={false}
            onChange={(when) => onChange({ ...draft, when })}
            pick={{ from: t("panel.fromPick"), to: t("panel.toPick") }}
          />
          {draft.when.kind === "today" && (
            <p className="text-xs text-[var(--color-text-muted)]">
              {t("many.starts", { date: words.date(today) })}
            </p>
          )}
        </fieldset>
        {tooMany && <Problem>{t("many.limit")}</Problem>}
        {body && !previewRefusal && (
          <section
            aria-label={t("panel.what")}
            aria-live="polite"
            className="space-y-1.5 text-[13px]"
          >
            {effect()}
          </section>
        )}
        {refusal && refusal !== "date" && (
          <Problem>{t(refusal === "limit" ? "many.limit" : `refusal.${refusal}`)}</Problem>
        )}
        {sameAsSaved && !refusal && (
          <Problem>
            {t(isUnconfirmed(failed.error) ? "panel.unconfirmed" : "panel.saveFailed")}
          </Problem>
        )}
        <SaveBar
          label={t("many.save", { count: assigned || people.length })}
          shiftChosen={chosen !== undefined}
          problems={problems}
          saving={saving}
          disabled={!assigned || (refusal !== null && refusal !== "conflict")}
          onSave={() =>
            body && chosen && onSave({ body, people, shift: entryName(chosen, locale) })
          }
        />
      </>
    );
  }

  return (
    <PanelShell title={title} saving={saving} onClose={onClose}>
      {people.length === 0 ? (
        <p ref={noneRef} tabIndex={-1} className="text-sm">
          {t("many.none")}
        </p>
      ) : (
        <>
          <details
            onToggle={(event) => setWhoOpen(event.currentTarget.open)}
            className="rounded-[var(--radius-md)] border border-[var(--color-border)]"
          >
            <summary
              ref={summaryRef}
              className="cursor-pointer px-3 py-2 text-[13px] font-semibold"
            >
              {t("many.who", { count: people.length })}
            </summary>
            <ul
              ref={listRef}
              className="max-h-48 overflow-y-auto border-t border-[var(--color-border)] px-3 py-1"
            >
              {whoOpen &&
                people.map((person, at) => (
                  <li
                    key={person.publicId}
                    className="flex items-center justify-between gap-2 text-[13px]"
                  >
                    <bdi className="min-w-0 break-words">{person.name}</bdi>
                    <Button
                      intent="toggle"
                      iconOnly
                      aria-label={t("many.leaveOut", { name: person.name })}
                      disabled={saving}
                      onClick={() => {
                        leftOutAt.current = at;
                        props.onLeaveOut(person);
                      }}
                    >
                      <X aria-hidden="true" size={14} />
                    </Button>
                  </li>
                ))}
            </ul>
          </details>
          {form()}
        </>
      )}
    </PanelShell>
  );
}

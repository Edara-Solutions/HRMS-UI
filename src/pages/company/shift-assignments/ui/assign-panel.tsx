import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { ClashExplanation, Problem, useShiftWords, WhenFields } from "@/features/company-shifts";
import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { Button } from "@/shared/ui/button";

import {
  type AssignDraft,
  type AssignmentBody,
  isHiredLater,
  isUnconfirmed,
  readDraft,
  type ScheduledPerson,
} from "../model/assignment";
import { AssignPreview } from "./assign-preview";
import { CurrentWork } from "./current-work";
import { PanelShell } from "./panel-shell";
import { SaveBar } from "./save-bar";
import { ShiftChoice } from "./shift-choice";
import { StartInstead } from "./start-instead";
import { useAssignShifts } from "./use-assign-shifts";
import { type SaveAttempt, useAssignmentCheck } from "./use-assignment-check";

interface AssignPanelProps {
  person: ScheduledPerson;
  draft: AssignDraft;
  onChange: (draft: AssignDraft) => void;
  onSave: (body: AssignmentBody, shiftName: string) => void;
  onClose: () => void;
  saving: boolean;
  /** The last save, when it failed. */
  failed: SaveAttempt | null;
  /** Shows the person's history in this panel, for those who may read it. */
  onHistory?: () => void;
}

export function AssignPanel(props: AssignPanelProps) {
  const { person, draft, onChange, onSave, onClose, saving, failed, onHistory } = props;
  const { t } = useTranslation(["shift-assignments", "organization"]);
  const words = useShiftWords();
  const locale = usePreferencesStore((state) => state.locale);
  const { items, chosen, gone, unavailable } = useAssignShifts(
    "POST /api/v1/company/users/{publicId}/shift-assignments",
    draft.shiftPublicId,
  );
  const check = useAssignmentCheck({ person, draft, chosen, failed });
  const { today, hireDate, body, problems, preview, refusal, failedSave } = check;

  // An overlap is explained whole, under the dates, in place of a line at one of them.
  const clashes = refusal?.reason === "clash" ? check.clashes : undefined;
  const said = (field: "from" | "to") =>
    refusal?.field === field && !check.unsure && !clashes
      ? t(`refusal.${refusal.reason}`, { date: words.date(hireDate) })
      : null;
  const ready = body !== null && chosen !== undefined;
  // After a conflict the change is previewed again, and can be saved once that has answered.
  const refused = refusal !== null && refusal.reason !== "conflict";

  /** A start chosen for them is a date, or the first day of a span that was asked for. */
  const kindAfter = draft.when.kind === "while" ? "while" : "date";
  const startingOn = (from: string): AssignDraft => ({
    ...draft,
    when: { ...draft.when, kind: kindAfter, from },
  });

  // The button that chose a start goes with the refusal, so the date it chose takes the focus.
  const startChosen = useRef(false);
  useEffect(() => {
    if (!startChosen.current) return;
    startChosen.current = false;
    document.getElementById("assign-from")?.focus();
  }, [draft.when]);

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
        {clashes && (
          <ClashExplanation
            name={person.name}
            clashes={clashes}
            wayOn={t("organization:shifts.clash.wayOn.assign")}
            action={
              body &&
              refusal?.field === "from" && (
                <StartInstead
                  publicId={person.publicId}
                  body={body}
                  startingOn={(from) => readDraft(startingOn(from), today).body}
                  onChoose={(from) => {
                    startChosen.current = true;
                    onChange(startingOn(from));
                  }}
                />
              )
            }
          />
        )}
        {ready && !refused && (
          <AssignPreview
            person={person}
            shift={chosen}
            body={body}
            preview={preview}
            held={check.held}
          />
        )}
        {refusal?.field === "form" && !gone && <Problem>{t(`refusal.${refusal.reason}`)}</Problem>}
        {failedSave && !refusal && (
          <Problem>
            {t(isUnconfirmed(failedSave.error) ? "panel.unconfirmed" : "panel.saveFailed")}
          </Problem>
        )}
        {draft.placed && (
          <Button intent="dismissive" size="sm" disabled={saving} onClick={onClose}>
            {t("board.putBack")}
          </Button>
        )}
        <SaveBar
          label={t("panel.save")}
          shiftChosen={chosen !== undefined}
          problems={problems}
          saving={saving}
          disabled={!check.changes || refused}
          onSave={() => ready && onSave(body, entryName(chosen, locale))}
        />
      </>
    );
  }

  /** What the board did to a planned Shift, in the title's words. */
  function title() {
    const values = { name: person.name };
    const moved = items.find((item) => item.publicId === draft.board?.shiftPublicId);
    if (!moved) return t("panel.title", values);
    const kind = body && body.startsOn !== draft.board?.startsOn ? "move" : "lastDay";
    return t(`panel.${kind}`, { ...values, shift: entryName(moved, locale) });
  }

  return (
    <PanelShell title={title()} saving={saving} onClose={onClose}>
      <div className="text-[13px] text-[var(--color-text-muted)]">
        {!isHiredLater(person) && <span>{t("panel.now")}: </span>}
        <CurrentWork person={person} />
      </div>
      {onHistory && (
        <Button intent="action" size="sm" disabled={saving} onClick={onHistory}>
          {t("history.button")}
        </Button>
      )}
      {form()}
    </PanelShell>
  );
}

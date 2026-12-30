import { useTranslation } from "react-i18next";

import { Problem, useShiftWords, WhenFields } from "@/features/company-shifts";
import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";

import {
  type AssignDraft,
  type AssignmentBody,
  isHiredLater,
  isUnconfirmed,
  type ScheduledPerson,
} from "../model/assignment";
import { AssignPreview } from "./assign-preview";
import { CurrentWork } from "./current-work";
import { PanelShell } from "./panel-shell";
import { SaveBar } from "./save-bar";
import { ShiftChoice } from "./shift-choice";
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
}

export function AssignPanel(props: AssignPanelProps) {
  const { person, draft, onChange, onSave, onClose, saving, failed } = props;
  const { t } = useTranslation(["shift-assignments", "organization"]);
  const words = useShiftWords();
  const locale = usePreferencesStore((state) => state.locale);
  const { items, chosen, gone, unavailable } = useAssignShifts(
    "POST /api/v1/company/users/{publicId}/shift-assignments",
    draft.shiftPublicId,
  );
  const check = useAssignmentCheck({ person, draft, chosen, failed });
  const { today, hireDate, body, problems, preview, refusal, failedSave } = check;

  const said = (field: "from" | "to") =>
    refusal?.field === field && !check.unsure
      ? t(`refusal.${refusal.reason}`, { date: words.date(hireDate) })
      : null;
  const ready = body !== null && chosen !== undefined;
  // After a conflict the change is previewed again, and can be saved once that has answered.
  const refused = refusal !== null && refusal.reason !== "conflict";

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

  return (
    <PanelShell title={t("panel.title", { name: person.name })} saving={saving} onClose={onClose}>
      <div className="text-[13px] text-[var(--color-text-muted)]">
        {!isHiredLater(person) && <span>{t("panel.now")}: </span>}
        <CurrentWork person={person} />
      </div>
      {form()}
    </PanelShell>
  );
}

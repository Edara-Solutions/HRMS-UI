import { useTranslation } from "react-i18next";

import { useShiftWords } from "@/features/company-shifts";
import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";

import {
  type AssignmentBody,
  type AssignmentPreview,
  effectOf,
  type Following,
  type SchedulePeriod,
} from "../model/assignment";

/** A period's Shift in the reader's language, or `null` where there is no schedule. */
export function usePeriodShift() {
  const locale = usePreferencesStore((state) => state.locale);
  return ({ shiftName, shiftNameLanguage, shiftSecondName }: SchedulePeriod) =>
    shiftName && shiftNameLanguage
      ? entryName(
          { name: shiftName, nameLanguage: shiftNameLanguage, secondName: shiftSecondName },
          locale,
        )
      : null;
}

interface EffectSummaryProps {
  name: string;
  shift: string;
  body: AssignmentBody;
  preview: AssignmentPreview;
  /** They have this Shift for good already. */
  held: boolean;
  /** For a Rotation: whether the person is on it already, so that its cycle starts again. */
  rotation?: "new" | "again";
}

/** One line for what saving does, what follows it, and who is told. */
export function EffectSummary({ name, shift, body, preview, held, rotation }: EffectSummaryProps) {
  const { t } = useTranslation("shift-assignments");
  const { date } = useShiftWords();
  const periodShift = usePeriodShift();
  const effect = effectOf(preview, body, held);
  const { startsOn, endsOn } = body;
  const from = date(startsOn);

  if (effect.kind === "same") {
    return <p className="font-semibold">{t("effect.same", { name, shift })}</p>;
  }

  const sentence = () => {
    if (!endsOn) return t("effect.from", { name, shift, date: from });
    if (endsOn === startsOn) return t("effect.day", { name, shift, date: from });
    return t("effect.span", { name, shift, from, to: date(endsOn) });
  };

  function said(next: Following) {
    if (next.kind === "nothing") return t("effect.nothingAfter", { date: date(next.date) });
    const values = {
      shift: periodShift(next.period) ?? t("list.noSchedule"),
      date: date(next.date),
    };
    return t(`effect.${next.kind === "takesOver" ? "takenOver" : next.kind}`, values);
  }

  const { employee, manager } = preview.notified;
  const told = employee ? (manager ? "both" : "employee") : manager ? "manager" : "none";

  return (
    <>
      <p className="font-semibold">{sentence()}</p>
      {rotation && (
        <p>
          {t(`effect.${rotation === "again" ? "rotationAgain" : "rotation"}`, { name, date: from })}
        </p>
      )}
      {effect.follows.map((next) => (
        <p key={`${next.kind}-${next.date}`}>{said(next)}</p>
      ))}
      {effect.replaces && <p>{t("effect.replaces")}</p>}
      <p className="text-[var(--color-text-muted)]">{t(`told.${told}`, { name })}</p>
    </>
  );
}

import type { Ref } from "react";
import { useTranslation } from "react-i18next";

import { useShiftWords } from "@/features/company-shifts";

import type { SaveVariables } from "./use-assignment-saves";

/** What was saved, in words that hold for a later or a temporary assignment too. */
export function SavedMessage({
  saved,
  ref,
}: {
  saved: SaveVariables;
  ref: Ref<HTMLParagraphElement>;
}) {
  const { t } = useTranslation("shift-assignments");
  const { date } = useShiftWords();
  const { name, shift, body } = saved;
  const { startsOn, endsOn } = body;
  const values = { name, shift, date: date(startsOn), from: date(startsOn) };
  const kind = !endsOn ? "from" : endsOn === startsOn ? "day" : "span";
  return (
    <p
      ref={ref}
      role="status"
      tabIndex={-1}
      // Stays in sight however far down the list the person was.
      className="sticky bottom-3 z-10 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 text-sm shadow-[var(--shadow-md)]"
    >
      {t(`saved.${kind}`, { ...values, to: endsOn && date(endsOn) })}
    </p>
  );
}

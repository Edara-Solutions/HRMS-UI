import { useTranslation } from "react-i18next";

import type { Repeats, ShiftDay } from "@/features/company-shifts";
import { useShiftWords } from "@/features/company-shifts";

import { MINIMUM_REST_HOURS, type Rest, restBetweenDays, shortRests } from "../model/rest";
import { About } from "./about";

/** The second pair goes on the first's sentence; "and" waits for the last thing named. */
function secondKey(minutes: number, more: boolean) {
  if (minutes) return "shifts.rest.then";
  return more ? "shifts.rest.nextNone" : "shifts.rest.lastNone";
}

/** Says once that some working days leave little rest between them. It stops nothing. */
export function RestNotice({ days, repeats }: { days: ShiftDay[]; repeats: Repeats }) {
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  const short = shortRests(days);
  const [first, second] = short;
  if (!first) return null;

  const named = ({ day, next, minutes }: Rest) => ({
    rest: words.duration(minutes),
    day: words.dayName(day, repeats),
    next: words.dayName(next, repeats),
  });
  const pairs = restBetweenDays(days).length;
  // A cycle of one day has no two days to name.
  const everywhere =
    short.length === pairs &&
    short.every((rest) => rest.minutes === first.minutes) &&
    (pairs > 1 || first.day === first.next);
  const parts = everywhere
    ? [
        first.minutes
          ? t("shifts.rest.always", { rest: words.duration(first.minutes) })
          : t("shifts.rest.never"),
      ]
    : [
        t(first.minutes ? "shifts.rest.only" : "shifts.rest.none", named(first)),
        ...(second ? [t(secondKey(second.minutes, short.length > 2), named(second))] : []),
        ...(short.length > 2 ? [t("shifts.rest.more", { count: short.length - 2 })] : []),
      ];
  const advice = t("shifts.rest.usual", { least: words.duration(MINIMUM_REST_HOURS * 60) });

  return (
    <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-2)] px-3 py-2 text-sm">
      <p role="status">{`${parts.join(t("shifts.listSeparator"))}. ${advice}`}</p>
      <About topic="rest" name={t("shifts.rest.title")} />
    </div>
  );
}

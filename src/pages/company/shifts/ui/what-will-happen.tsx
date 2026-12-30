import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Repeats, ShiftDay } from "@/features/company-shifts";
import { useShiftWords, useToldWords } from "@/features/company-shifts";
import { Button } from "@/shared/ui/button";

import type { HoursChange } from "../model/hours-change";
import {
  dayChanges,
  daysDiffer,
  differences,
  previewLine,
  stoppedSets,
} from "../model/hours-effect";
import { type HoursList, listedPeriods, type PreviewPeriod } from "../model/hours-over-time";

const SHOWN = 4;

/** Why the box cannot say yet, or the server's periods for the draft as it is now. */
export type Effect =
  | { kind: "waiting" | "dates" | "unknown" }
  /** `retrying` keeps the button that asked. */
  | { kind: "working"; retrying?: boolean }
  | {
      kind: "known";
      preview: PreviewPeriod[];
      added: HoursChange;
      /** Current employees whose days the change alters, and who would be told. */
      employeesAffected: number;
      notified: { employees: number; managers: number };
    };

interface WhatWillHappenProps {
  list: HoursList;
  effect: Effect;
  repeats: Repeats;
  today: string;
  onRetry: () => void;
}

/** The change in plain words, before it is saved: the server's answers compared. */
export function WhatWillHappen({ list, effect, repeats, today, onRetry }: WhatWillHappenProps) {
  const { t } = useTranslation(["organization", "shift-assignments"]);
  const words = useShiftWords();
  const told = useToldWords();
  const hours = (day: ShiftDay) => words.placed(words.comparedHours(day), day.kind === "remote");
  const [all, setAll] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const messageRef = useRef<HTMLParagraphElement>(null);
  /** A button that goes away once it has worked hands its focus to what it brought. */
  const handOver = useRef<"asked" | "working" | null>(null);
  useEffect(() => {
    if (!handOver.current) {
      return;
    }
    if (effect.kind === "working") {
      handOver.current = "working";
    } else if (listRef.current) {
      handOver.current = null;
      listRef.current.focus();
    } else if (handOver.current === "working") {
      // The retry is over: what it was answered with takes focus, unless the button is still there.
      handOver.current = null;
      if (effect.kind !== "unknown") {
        messageRef.current?.focus();
      }
    }
  });

  const after =
    effect.kind === "known" ? previewLine(list, effect.preview, effect.added) : undefined;

  function sentences(found: ReturnType<typeof differences>) {
    return found.map((stretch) => {
      const { startsOn, endsOn, before, after: next, weekdays } = stretch;
      const changes =
        before.days.length === next.days.length
          ? dayChanges(before.days, next.days, weekdays).map((group) =>
              t("shifts.will.change", {
                days: words.dayNames(group.days, repeats),
                before: hours(group.before),
                after: hours(group.after),
              }),
            )
          : [
              daysDiffer(stretch) &&
                t("shifts.will.length", {
                  before: words.dayCount(before.days.length),
                  after: words.dayCount(next.days.length),
                  hours: words.pattern(next.days, repeats),
                }),
            ];
      if (before.worksOnHolidays !== next.worksOnHolidays) {
        changes.push(
          t(next.worksOnHolidays ? "shifts.will.holidaysOn" : "shifts.will.holidaysOff"),
        );
      }
      return t("shifts.will.line", {
        dates: words.dates(startsOn, endsOn, today),
        changes: changes.filter(Boolean).join(" "),
      });
    });
  }

  if (effect.kind === "known" && after) {
    const found = differences(listedPeriods(list), after, today, repeats);
    const stretches = found.length ? sentences(found) : [t("shifts.will.nothing")];
    const more = all ? 0 : Math.max(0, stretches.length - SHOWN);
    const never = found.length
      ? stoppedSets(list, effect.preview, effect.added.startsOn).map((set) =>
          t("shifts.will.never", { date: words.date(set.startsOn) }),
        )
      : [];
    const { employeesAffected, notified } = effect;
    return (
      <div className="space-y-2">
        <ul ref={listRef} tabIndex={-1} className="space-y-1">
          {[...stretches.slice(0, stretches.length - more), ...never].map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="font-semibold">
          {employeesAffected
            ? t("shifts.will.affected", {
                people: t("shift-assignments:many.people", { count: employeesAffected }),
              })
            : t("shifts.will.nobody")}
        </p>
        {(employeesAffected > 0 || notified.employees > 0 || notified.managers > 0) && (
          <p className="text-[var(--color-text-muted)]">{told(notified)}</p>
        )}
        {more > 0 && (
          <Button
            intent="action"
            size="sm"
            onClick={() => {
              handOver.current = "asked";
              setAll(true);
            }}
          >
            {t("shifts.will.more", { count: more })}
          </Button>
        )}
      </div>
    );
  }
  // An answer that names hours not read with it says nothing either.
  const kind = effect.kind === "known" ? "unknown" : effect.kind;
  const retrying = effect.kind === "working" && effect.retrying;
  return (
    <div className="space-y-2">
      <p ref={messageRef} tabIndex={-1} className="text-[var(--color-text-muted)]">
        {t(`shifts.will.${kind}`)}
      </p>
      {(kind === "unknown" || retrying) && (
        <Button
          intent="action"
          size="sm"
          aria-disabled={retrying}
          onBlur={() => {
            handOver.current = null;
          }}
          onClick={() => {
            if (!retrying) {
              handOver.current = "asked";
              onRetry();
            }
          }}
        >
          {t("state.retry")}
        </Button>
      )}
    </div>
  );
}

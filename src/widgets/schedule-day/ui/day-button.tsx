import type { ComponentProps } from "react";

import { cn } from "@/shared/lib/cn";

import type { ScheduleDay, SchedulePerson } from "../model/day";
import { useDayWords } from "./use-day-words";

/** Finds the button of one person's day again, to return focus to it. */
export const dayKey = (publicId: string, date: string) => `${publicId}|${date}`;

interface DayButtonProps extends ComponentProps<"button"> {
  person: SchedulePerson;
  day: ScheduleDay;
  open: boolean;
}

/** One person's day, said whole to a screen reader. */
export function DayButton({ person, day, open, className, children, ...props }: DayButtonProps) {
  const words = useDayWords();
  return (
    <button
      type="button"
      data-day={dayKey(person.publicId, day.date)}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={words.list([
        person.name,
        words.fullDate(day.date),
        words.describe(day, person.branch?.publicId).said,
      ])}
      className={cn(
        "cursor-pointer rounded-[var(--radius-md)] hover:ring-1 hover:ring-inset hover:ring-[var(--color-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]",
        open && "ring-2 ring-inset ring-[var(--color-primary)]",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

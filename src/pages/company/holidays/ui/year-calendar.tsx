import {
  type KeyboardEvent,
  memo,
  type MouseEvent,
  type PointerEvent,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { Tooltip } from "@/shared/ui/tooltip";

import type { Holiday } from "../api/holidays";
import { addDays, type DateRange, holidaysOn, monthDays } from "../model/calendar";
import { fullDate, monthName, weekdayInitials } from "../model/format";
import { cellOf, dateOf } from "./day-cell";

/** A holiday drawn on the calendar; a draft is one that is not stored yet. */
export type CalendarHoliday = Holiday & { draft?: boolean };

interface YearCalendarProps {
  year: number;
  today: string;
  holidays: readonly CalendarHoliday[];
  /** The days of the holiday being written that are not yet a band. */
  picked: DateRange | null;
  /** Where the holiday being moved still is in the server's record. */
  left: DateRange | null;
  dragging: boolean;
  /** A day chosen by tap or keyboard. */
  onChoose: (date: string) => void;
  /** A mouse press, which may become a drag. */
  onPress: (date: string) => void;
}

const within = (range: DateRange | null, date: string) =>
  range !== null && range.startsOn <= date && date <= range.endsOn;

interface MonthProps {
  year: number;
  month: number;
  today: string;
  /** Those that touch this month. */
  holidays: readonly CalendarHoliday[];
  picked: DateRange | null;
  left: DateRange | null;
  dragging: boolean;
  tabStop: string | null;
}

const sameMonth = (a: MonthProps, b: MonthProps) =>
  a.year === b.year &&
  a.month === b.month &&
  a.today === b.today &&
  a.picked === b.picked &&
  a.left === b.left &&
  a.dragging === b.dragging &&
  a.tabStop === b.tabStop &&
  a.holidays.length === b.holidays.length &&
  a.holidays.every((holiday, index) => holiday === b.holidays[index]);

/** Drawn again only when its own days change, so that a drag stays quick. */
const Month = memo(function Month({
  year,
  month,
  today,
  holidays,
  picked,
  left,
  dragging,
  tabStop,
}: MonthProps) {
  const { t } = useTranslation("holidays");
  const locale = usePreferencesStore((state) => state.locale);
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  const { blanks, days } = monthDays(year, month);
  const current = today.startsWith(days[0]?.slice(0, 7) ?? "none");

  function day(date: string) {
    const here = holidaysOn(holidays, date);
    const [shown] = here;
    const past = date < today;
    const names = here
      .map((holiday) =>
        t("dayHoliday", {
          name: entryName(holiday, locale),
          coverage: holiday.wholeCompany
            ? t("key.all")
            : holiday.branches.map((branch) => entryName(branch, locale)).join(", "),
        }),
      )
      .join("; ");
    const label = names
      ? t("dayLabel", { date: fullDate(date, locale), holidays: names })
      : fullDate(date, locale);
    return (
      <Tooltip
        key={date}
        content={here.map((holiday) => entryName(holiday, locale)).join(", ")}
        disabled={dragging}
        className="block"
      >
        <button
          type="button"
          data-date={date}
          data-band={shown ? (past ? "past" : shown.wholeCompany ? "all" : "some") : undefined}
          data-picked={within(picked, date) || undefined}
          data-left={within(left, date) || undefined}
          tabIndex={date === tabStop ? 0 : -1}
          aria-label={past ? `${label} (${t("dayPast")})` : label}
          data-draft={shown?.draft || undefined}
          data-many={here.length > 1 || undefined}
          aria-current={date === today ? "date" : undefined}
          className={cn(
            "relative flex h-[31px] w-full cursor-pointer select-none items-center justify-center text-[12.5px] tabular-nums outline-offset-[-2px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-text)]",
            !shown && "rounded-[var(--radius-sm)] hover:bg-[var(--color-surface-2)]",
            !shown && past && "text-[var(--color-text-faint)]",
            within(left, date) && !shown && "bg-[var(--color-surface-2)]",
            shown && "font-semibold",
            shown && past && "bg-[var(--color-surface-2)] text-[var(--color-text-muted)]",
            shown &&
              !past &&
              (shown.wholeCompany
                ? "bg-[var(--color-primary-fill)] text-[var(--color-on-primary)]"
                : "bg-[var(--color-primary-soft)] text-[var(--color-primary)]"),
            shown && (date === shown.startsOn || date === first) && "rounded-s-[var(--radius-md)]",
            shown && (date === shown.endsOn || date === last) && "rounded-e-[var(--radius-md)]",
            shown?.draft &&
              "shadow-[0_2px_0_color-mix(in_srgb,var(--color-primary)_45%,transparent)]",
            within(picked, date) &&
              "outline outline-2 outline-dashed outline-[var(--color-primary)]",
          )}
        >
          {Number(date.slice(8))}
          {here.length > 1 && (
            <span
              aria-hidden="true"
              className="absolute end-1 top-1 size-1 rounded-full bg-current"
            />
          )}
          {date === today && (
            <span
              aria-hidden="true"
              className="absolute bottom-[3px] h-0.5 w-3.5 rounded-full bg-current"
            />
          )}
        </button>
      </Tooltip>
    );
  }

  return (
    <section aria-labelledby={`month-${month}`}>
      <h2
        id={`month-${month}`}
        className={cn("mb-2 text-[13.5px] font-semibold", current && "text-[var(--color-primary)]")}
      >
        {monthName(year, month, locale)}
      </h2>
      <div className="grid grid-cols-7">
        {weekdayInitials(locale).map((initial, weekday) => (
          <span
            // Initials repeat, so the weekday's place names it.
            key={`weekday-${weekday}`}
            aria-hidden="true"
            className="pb-1 text-center text-[11px] text-[var(--color-text-faint)]"
          >
            {initial}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, blank) => (
          <span key={blank} aria-hidden="true" />
        ))}
        {days.map(day)}
      </div>
    </section>
  );
}, sameMonth);

export function YearCalendar({
  year,
  today,
  holidays,
  picked,
  left,
  dragging,
  onChoose,
  onPress,
}: YearCalendarProps) {
  const { i18n } = useTranslation("holidays");
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  const [cursor, setCursor] = useState<string>();
  // The one day the Tab key stops on; the arrows move from it.
  const tabStop =
    cursor?.startsWith(`${year}-`) === true ? cursor : today.startsWith(`${year}-`) ? today : first;
  const pressed = useRef(false);

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    const date = dateOf(event.target);
    const forward = i18n.dir() === "rtl" ? "ArrowLeft" : "ArrowRight";
    const back = i18n.dir() === "rtl" ? "ArrowRight" : "ArrowLeft";
    const steps: Record<string, number> = { [forward]: 1, [back]: -1, ArrowDown: 7, ArrowUp: -7 };
    const step = steps[event.key];
    if (!date || step === undefined) return;
    event.preventDefault();
    const next = addDays(date, step);
    if (next < first || next > last) return;
    setCursor(next);
    event.currentTarget.querySelector<HTMLElement>(`[data-date="${next}"]`)?.focus();
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    const date = dateOf(event.target);
    // A finger scrolls and taps; only a mouse or pen drags.
    if (!date || event.button !== 0 || event.pointerType === "touch") return;
    event.preventDefault();
    // Preventing the press keeps it from selecting text, and from focusing, which the day still needs.
    cellOf(event.target)?.focus({ preventScroll: true });
    pressed.current = true;
    setCursor(date);
    onPress(date);
  }

  function click(event: MouseEvent<HTMLDivElement>) {
    const date = dateOf(event.target);
    const handled = pressed.current && event.detail > 0;
    pressed.current = false;
    if (!date || handled) return;
    setCursor(date);
    onChoose(date);
  }

  return (
    <div
      className="grid gap-x-8 gap-y-7 sm:grid-cols-2 xl:grid-cols-3"
      onKeyDown={keyDown}
      onPointerDown={pointerDown}
      onClick={click}
    >
      {Array.from({ length: 12 }, (_, month) => {
        const key = `${year}-${String(month + 1).padStart(2, "0")}`;
        const from = `${key}-01`;
        const to = `${key}-31`;
        const inMonth = (range: DateRange) => range.startsOn <= to && range.endsOn >= from;
        return (
          <Month
            key={month}
            year={year}
            month={month}
            today={today}
            holidays={holidays.filter(inMonth)}
            picked={picked && inMonth(picked) ? picked : null}
            left={left && inMonth(left) ? left : null}
            dragging={dragging}
            tabStop={tabStop.startsWith(key) ? tabStop : null}
          />
        );
      })}
    </div>
  );
}

import { TriangleAlert } from "lucide-react";
import { memo } from "react";
import { useTranslation } from "react-i18next";

import { useShiftWords } from "@/features/company-shifts";
import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { addDays, daysBetween } from "@/shared/lib/date-edge";
import { Skeleton } from "@/shared/ui/skeleton";

import type { ScheduledPerson } from "../model/assignment";
import { type Bar, type DrawnShift, noScheduleSpans, rowBars } from "../model/board-layout";
import { earliestFor, liftable } from "../model/board-move";

/** What is chosen or moved and not saved. */
export interface Plan {
  from: string;
  to: string | null;
  replaces?: string;
  name?: string;
  clash?: boolean;
}

/** A place along the track, which mirrors itself with the reading direction. */
const at = (offset: number, length: number) => ({
  insetInlineStart: `calc(var(--day) * ${offset})`,
  width: `calc(var(--day) * ${length})`,
});

export const patterns = {
  day: "border border-[color-mix(in_srgb,var(--color-primary)_40%,transparent)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]",
  night:
    "border border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-on-primary)]",
  rotation:
    "border border-dashed border-[var(--color-primary)] bg-[repeating-linear-gradient(135deg,var(--color-primary-soft)_0_6px,var(--color-surface)_6px_10px)] text-[var(--color-primary)]",
  unknown:
    "border border-[var(--color-border)] bg-[var(--color-surface-2)] text-[var(--color-text)]",
};

function ShiftBar({ bar, today, faded }: { bar: Bar; today: string; faded: boolean }) {
  const locale = usePreferencesStore((state) => state.locale);
  const lifts = bar.assignment ? liftable(bar.assignment, today) : null;
  return (
    <div
      data-bar={bar.assignment?.publicId}
      style={at(bar.offset, bar.length)}
      className={cn(
        "pointer-events-none absolute top-2 flex h-7 items-center overflow-hidden rounded-[var(--radius-sm)] px-1.5 text-[11px] font-semibold whitespace-nowrap",
        patterns[bar.pattern],
        faded && "opacity-35",
      )}
    >
      {/* Free days are drawn quieter. */}
      {bar.free.map((day) => (
        <span
          key={day}
          style={at(day, 1)}
          className="absolute inset-y-0 bg-[color-mix(in_srgb,var(--color-surface)_60%,transparent)]"
        />
      ))}
      <bdi className="relative truncate">{entryName(bar.name, locale)}</bdi>
      {lifts?.end && bar.ends && (
        <span className="absolute inset-y-1 end-0.5 w-1 rounded-full bg-current opacity-50" />
      )}
    </div>
  );
}

interface BoardRowProps {
  person: ScheduledPerson;
  index: number;
  start: string;
  count: number;
  shifts: readonly DrawnShift[];
  /** Whether the person as given was read for these days. */
  read: boolean;
  plan: Plan | null;
  ticked: boolean;
  onTick: (people: ScheduledPerson[], on: boolean) => void;
  onOpen: (person: ScheduledPerson) => void;
  locked: boolean;
  /** The keyboard's day, on the one row it is on. */
  cursorDay: number | null;
  /** The open form came from that day, and closing it goes back there. */
  cameFrom: boolean;
  readOnly: boolean;
  onDay: (person: ScheduledPerson, day: number) => void;
  onChoose: (person: ScheduledPerson, date: string, day: number) => void;
}

/** The days of the row the keyboard is on, each a cell it can stand in. */
function DayCells({ bars, ...props }: BoardRowProps & { cursorDay: number; bars: Bar[] }) {
  const { person, start, count } = props;
  const { t } = useTranslation("shift-assignments");
  const { date } = useShiftWords();
  const locale = usePreferencesStore((state) => state.locale);
  const earliest = earliestFor(person);
  return (
    <div className="absolute inset-0 flex">
      {Array.from({ length: count }, (_, index) => {
        const value = addDays(start, index);
        const bar = bars.find((item) => index >= item.offset && index < item.offset + item.length);
        const off = bar?.free.includes(index - bar.offset);
        const none = t(props.read ? "board.noSchedule" : "list.loading");
        const shift = bar ? entryName(bar.name, locale) : none;
        return (
          <button
            key={value}
            type="button"
            role="gridcell"
            data-return={props.cameFrom && index === props.cursorDay ? person.publicId : undefined}
            tabIndex={index === props.cursorDay ? 0 : -1}
            aria-label={`${t("board.cell", { name: person.name, date: date(value, true), shift })}${off ? `, ${t("board.dayOff")}` : ""}`}
            onFocus={() => props.onDay(person, index)}
            // A press by a screen reader arrives as a click with no pointer.
            onClick={(event) => {
              if (event.detail === 0 && !props.readOnly && value >= earliest)
                props.onChoose(person, value, index);
            }}
            style={at(index, 1)}
            className="absolute inset-y-0 cursor-[inherit] rounded-[var(--radius-sm)] focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
          />
        );
      })}
    </div>
  );
}

export const BoardRow = memo(function BoardRow(props: BoardRowProps) {
  const { person, start, count, shifts, plan, read } = props;
  const { t } = useTranslation("shift-assignments");
  const locale = usePreferencesStore((state) => state.locale);
  const bars = read ? rowBars(person, start, count, shifts) : [];
  const planned = plan && {
    offset: Math.max(0, daysBetween(start, plan.from)),
    end: plan.to ? Math.min(count, daysBetween(start, plan.to) + 1) : count,
  };

  return (
    <div
      role="row"
      aria-label={person.name}
      // Rows out of sight are neither laid out nor painted.
      className="flex h-11 border-t border-[var(--color-border)] [contain-intrinsic-height:auto_44px] [content-visibility:auto]"
    >
      <div
        role="rowheader"
        className="sticky start-0 z-20 flex w-[var(--names)] shrink-0 items-center gap-2 bg-[var(--color-surface)] px-2 max-md:gap-1 max-md:px-1"
      >
        <input
          type="checkbox"
          aria-label={t("many.tick", { name: person.name })}
          // The board is one tab stop: its days, from which X ticks.
          tabIndex={-1}
          checked={props.ticked}
          disabled={props.locked}
          onChange={({ target }) => props.onTick([person], target.checked)}
          className="size-4 shrink-0 accent-[var(--color-primary)] max-md:size-3.5"
        />
        <button
          type="button"
          data-person={person.publicId}
          tabIndex={-1}
          aria-label={t("list.choose", { name: person.name })}
          onClick={() => props.onOpen(person)}
          className="line-clamp-2 min-w-0 flex-1 cursor-pointer text-start text-[13px] leading-tight font-semibold break-words underline-offset-4 hover:underline"
        >
          {/* On the text itself: a button takes its font from around it. */}
          <bdi className="max-md:block max-md:text-[11px] max-md:leading-tight">{person.name}</bdi>
        </button>
      </div>
      <div
        data-track
        data-row={props.index}
        className="relative w-[calc(var(--day)*var(--days))] shrink-0 bg-[repeating-linear-gradient(to_right,var(--color-border)_0_1px,transparent_1px_var(--day))] rtl:bg-[repeating-linear-gradient(to_left,var(--color-border)_0_1px,transparent_1px_var(--day))] data-[hover=end]:cursor-ew-resize data-[hover=move]:cursor-grab data-[hover=refused]:cursor-not-allowed data-[hover=select]:cursor-cell"
      >
        {!read && (
          <div
            role="img"
            aria-label={t("list.loading")}
            className="pointer-events-none absolute inset-x-1 top-2"
          >
            <Skeleton className="h-7 w-full" />
          </div>
        )}
        {(read ? noScheduleSpans(person, bars, start, count) : []).map((span) => (
          <div
            key={span.offset}
            style={at(span.offset, span.length)}
            className="pointer-events-none absolute top-2 flex h-7 items-center overflow-hidden rounded-[var(--radius-sm)] border border-dashed border-[var(--color-border)] px-1.5 text-[11px] whitespace-nowrap text-[var(--color-text-muted)]"
          >
            <span className="truncate">{t("board.noSchedule")}</span>
          </div>
        ))}
        {bars.map((bar) => (
          <ShiftBar
            key={bar.offset}
            bar={bar}
            today={person.today}
            faded={plan?.replaces !== undefined && plan.replaces === bar.assignment?.publicId}
          />
        ))}
        {person.dayChanges.map(({ publicId, date, state }) => {
          const offset = daysBetween(start, date);
          return state === "CANCELLED" || offset < 0 || offset >= count ? null : (
            <span
              key={publicId}
              role="img"
              aria-label={t("board.dayChange")}
              style={{ insetInlineStart: `calc(var(--day) * ${offset + 0.5} - 3px)` }}
              className="pointer-events-none absolute bottom-0.5 size-1.5 rounded-full bg-[var(--color-warning)]"
            />
          );
        })}
        {planned && planned.end > planned.offset && (
          <div
            data-plan
            style={at(planned.offset, planned.end - planned.offset)}
            className={cn(
              "pointer-events-none absolute top-1 flex h-9 items-center gap-1 overflow-hidden rounded-[var(--radius-sm)] border-2 border-dashed border-[var(--color-text)] bg-[color-mix(in_srgb,var(--color-primary)_22%,var(--color-surface))] px-1.5 text-[11px] font-semibold whitespace-nowrap",
              plan.clash && "border-[var(--color-danger)]",
            )}
          >
            {plan.clash && (
              <TriangleAlert
                role="img"
                aria-label={t("board.clash")}
                size={13}
                className="shrink-0 text-[var(--color-danger)]"
              />
            )}
            <bdi className="truncate">{plan.name ?? t("board.plan")}</bdi>
          </div>
        )}
        {props.cursorDay !== null && (
          <DayCells {...props} cursorDay={props.cursorDay} bars={bars} />
        )}
        <span className="sr-only">{bars.map((bar) => entryName(bar.name, locale)).join(", ")}</span>
      </div>
    </div>
  );
});

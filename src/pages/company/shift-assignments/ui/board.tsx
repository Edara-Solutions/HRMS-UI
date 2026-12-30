import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

import { changeDates, useShiftWords } from "@/features/company-shifts";
import { OperationRefusal, useCompanyAccess } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { addDays, daysBetween } from "@/shared/lib/date-edge";
import { Button } from "@/shared/ui/button";

import { assignmentPreviewQuery } from "../api/assign-shift";
import { readDraft, type ScheduledPerson } from "../model/assignment";
import { type Bar, boardDays, type DrawnShift, rowBars, weekStart } from "../model/board-layout";
import {
  arrowStep,
  earliestFor,
  liftable,
  movedDraft,
  selectedDraft,
  shifted,
  type Stretch,
} from "../model/board-move";
import { boardWeeks, type ShiftAssignmentsSearch } from "../model/page-search";
import { createBoardDrag, type Scene, type Why } from "./board-drag";
import { BoardRow, patterns, type Plan } from "./board-row";
import type { useAssignment } from "./use-assignment";

interface BoardProps {
  people: ScheduledPerson[];
  /** Whether they were read for the days shown. */
  read: boolean;
  shifts: readonly (DrawnShift & {
    name: string;
    nameLanguage: "en" | "ar";
    secondName: string | null;
  })[];
  search: ShiftAssignmentsSearch;
  /** The Company's day. */
  today: string;
  phone: boolean;
  assignment: ReturnType<typeof useAssignment>;
  ticked: ReadonlyMap<string, ScheduledPerson>;
  onTick: (people: ScheduledPerson[], on: boolean) => void;
  onChange: (patch: Partial<ShiftAssignmentsSearch>) => void;
}

/** The keyboard's place, and what it has chosen or picked up. */
interface Cursor {
  person: string;
  day: number;
  /** The other end of days chosen with Shift. */
  anchor?: number;
  held?: { bar: Bar; stretch: Stretch };
  /** A form was opened from here. */
  opened?: boolean;
}

/** The draft of the open form as it shows on its row, with whether its preview found an overlap. */
function useDrawnPlan({
  assignment,
  shifts,
  today,
}: BoardProps): { person: string; plan: Plan } | null {
  const identity = useCompanyAccess().user?.publicId ?? "";
  const locale = usePreferencesStore((state) => state.locale);
  const { person, draft } = assignment;
  const body = person ? readDraft(draft, person.today).body : null;
  // Only reads what the form's own preview was answered.
  const preview = useQuery({
    ...assignmentPreviewQuery(identity, person?.publicId ?? "", body),
    enabled: false,
  });
  if (!person) return null;
  const chosen = shifts.find((shift) => shift.publicId === draft.shiftPublicId);
  const { dates } = changeDates(draft.when, person.today || today);
  if (!dates || !(chosen || draft.placed || draft.when.kind !== "today")) return null;
  return {
    person: person.publicId,
    plan: {
      from: dates.startsOn,
      to: dates.endsOn ?? null,
      replaces: draft.board?.replacesPublicId,
      name: chosen && entryName(chosen, locale),
      clash: preview.error instanceof OperationRefusal && preview.error.clashes !== undefined,
    },
  };
}

export function Board(props: BoardProps) {
  const { people, read, shifts, search, today, phone, assignment } = props;
  const { t } = useTranslation("shift-assignments");
  const { date, initialDayName } = useShiftWords();
  const locale = usePreferencesStore((state) => state.locale);
  const access = useCompanyAccess();
  const readOnly =
    access.availability("POST /api/v1/company/users/{publicId}/shift-assignments").state !==
    "enabled";
  const weeks = boardWeeks(search);
  const start = weekStart(search.start ?? today);
  const days = boardDays(start, weeks);
  const [said, setSaid] = useState("");
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const drawn = useDrawnPlan(props);

  const barsOf = (person: ScheduledPerson) =>
    read ? rowBars(person, start, days.length, shifts) : [];
  const dayAt = (date: string) => Math.max(0, Math.min(days.length - 1, daysBetween(start, date)));
  const short = (day: string) => date(day, true);
  const range = ({ from, to }: Stretch) =>
    to && to !== from
      ? t("board.range", { from: short(from), to: short(to) })
      : to
        ? short(from)
        : t("board.from", { from: short(from) });
  const barName = (bar: Bar | undefined) => (bar ? entryName(bar.name, locale) : "");

  /** Keeps the day a form was opened from, to return to. */
  const cameFrom = (person: ScheduledPerson, day: number) =>
    setCursor({ person: person.publicId, day, opened: true });
  const select = (person: ScheduledPerson, from: string, to: string, day = dayAt(from)) => {
    cameFrom(person, day);
    assignment.open(person, selectedDraft(from, to));
  };
  const move = (person: ScheduledPerson, bar: Bar, stretch: Stretch, day = bar.offset) => {
    if (!bar.assignment) return;
    cameFrom(person, day);
    assignment.open(person, movedDraft(bar.assignment, stretch));
  };

  const scene: Scene = {
    people,
    barsOf,
    days,
    readOnly,
    noDrag: phone || readOnly || !read,
    label: (stretch, bar, why) => {
      // Days over a running Shift can still be chosen, so they are said with the reason.
      if (why === "started") return `${range(stretch)} · ${t("board.why.started")}`;
      if (why) return t(`board.why.${why}`);
      return bar
        ? t("board.moving", { shift: barName(bar), dates: range(stretch) })
        : range(stretch);
    },
    say: (why: Why) => setSaid(t(`board.why.${why}`)),
    onSelect: select,
    onMove: move,
  };
  const current = useRef(scene);
  useLayoutEffect(() => {
    current.current = scene;
  });
  const drag = useRef<ReturnType<typeof createBoardDrag>>(undefined);
  useEffect(() => {
    if (!scroller.current) return;
    drag.current = createBoardDrag(scroller.current, () => current.current);
    return () => drag.current?.destroy();
  }, []);
  // A drag over rows that are read again would drop on the wrong days.
  useEffect(() => drag.current?.cancel(), [people, start, weeks]);

  const open = useRef(assignment.open);
  useLayoutEffect(() => {
    open.current = assignment.open;
  });
  const openPerson = useCallback((person: ScheduledPerson) => {
    // Chosen by name: closing goes back to the name.
    setCursor((last) => last && { ...last, opened: false });
    open.current(person);
  }, []);
  const tick = useRef(props.onTick);
  useLayoutEffect(() => {
    tick.current = props.onTick;
  });
  const tickPerson = useCallback(
    (ticked: ScheduledPerson[], on: boolean) => tick.current(ticked, on),
    [],
  );
  const placeCursor = useCallback((person: ScheduledPerson, index: number) => {
    setCursor((last) =>
      last?.person === person.publicId && last.day === index
        ? last
        : { person: person.publicId, day: index },
    );
  }, []);
  const chooseDay = useCallback((person: ScheduledPerson, value: string, index: number) => {
    setCursor({ person: person.publicId, day: index, opened: true });
    open.current(person, selectedDraft(value, value));
  }, []);

  const todayAt = dayAt(today);
  const row = Math.max(
    0,
    people.findIndex((person) => person.publicId === cursor?.person),
  );
  const day = Math.min(cursor?.day ?? todayAt, days.length - 1);
  const active = people[row];

  // The keyboard's focus follows its place.
  const follow = useRef(false);
  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    scroller.current?.querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')?.focus();
  });

  function keys(event: KeyboardEvent<HTMLElement>) {
    if (!(event.target instanceof HTMLElement) || event.target.getAttribute("role") !== "gridcell")
      return;
    if (!active) return;
    const rtl = document.documentElement.dir === "rtl";
    const step = arrowStep(event.key, rtl);
    const held = cursor?.held;
    const place: Cursor = { ...cursor, person: active.publicId, day };
    const picks = event.code === "KeyM";
    const ticks = event.code === "KeyX";
    if (!step && !picks && !ticks && !["Enter", " ", "Escape"].includes(event.key)) return;
    event.preventDefault();
    follow.current = true;

    if (ticks) {
      if (assignment.locked) return;
      const on = !props.ticked.has(active.publicId);
      props.onTick([active], on);
      setSaid(t(on ? "board.ticked" : "board.unticked", { name: active.name }));
      return;
    }

    if (held) {
      const lifts = held.bar.assignment && liftable(held.bar.assignment, active.today);
      if (step) {
        // One begun today cannot move, so the arrows are for its last day.
        const grip = event.shiftKey || !lifts?.move ? "end" : "move";
        if (grip === "end" && !(lifts?.end && held.bar.ends)) return;
        const { from, to } = held.stretch;
        const next = shifted({ from, to }, grip, step.days, earliestFor(active), held.bar.to);
        setCursor({ ...place, held: { ...held, stretch: next } });
        setSaid(t("board.moving", { shift: barName(held.bar), dates: range(next) }));
      } else if (event.key === "Escape") {
        setCursor({ ...place, held: undefined });
        setSaid(t("board.restored"));
      } else if (!picks) {
        follow.current = false;
        setCursor({ ...place, held: undefined });
        move(active, held.bar, held.stretch, day);
      }
      return;
    }

    if (step) {
      const nextRow = Math.max(0, Math.min(people.length - 1, row + step.rows));
      const nextDay = Math.max(0, Math.min(days.length - 1, day + step.days));
      const person = people[nextRow] as ScheduledPerson;
      const anchor = event.shiftKey && !step.rows ? (cursor?.anchor ?? day) : undefined;
      setCursor({ person: person.publicId, day: nextDay, anchor });
      setSaid(
        anchor === undefined
          ? ""
          : t("board.chosen", { name: person.name, dates: range(selectedSpan(anchor, nextDay)) }),
      );
      return;
    }
    if (event.key === "Escape") {
      setCursor({ person: active.publicId, day });
      return;
    }
    if (readOnly) return setSaid(t("board.why.read"));
    if (picks) {
      const bar = barsOf(active).find(
        (item) => day >= item.offset && day < item.offset + item.length,
      );
      if (!read) return;
      const lifts = bar?.assignment && liftable(bar.assignment, active.today);
      if (!bar) return setSaid(t("board.noSchedule"));
      const ends = lifts?.end && bar.ends;
      if (!bar.assignment || !(lifts?.move || ends)) return setSaid(t("board.why.started"));
      const { startsOn, endsOn } = bar.assignment;
      setCursor({ ...place, held: { bar, stretch: { from: startsOn, to: endsOn } } });
      const words = !lifts.move ? "board.heldEnd" : ends ? "board.held" : "board.heldMove";
      setSaid(t(words, { shift: barName(bar) }));
      return;
    }
    const chosen = selectedSpan(cursor?.anchor ?? day, day);
    const earliest = earliestFor(active);
    const last = chosen.to ?? chosen.from;
    if (last < earliest)
      return setSaid(t(last < active.today ? "board.why.past" : "board.why.hire"));
    follow.current = false;
    const from = chosen.from < earliest ? earliest : chosen.from;
    select(active, from, chosen.to ?? chosen.from, day);
  }

  function selectedSpan(one: number, other: number) {
    const [a, b] = [Math.min(one, other), Math.max(one, other)];
    return { from: days[a] as string, to: days[b] as string };
  }

  const chosenSpan = cursor?.anchor === undefined ? null : selectedSpan(cursor.anchor, cursor.day);

  function planFor(person: ScheduledPerson): Plan | null {
    if (person.publicId === cursor?.person) {
      if (cursor.held)
        return {
          ...cursor.held.stretch,
          replaces: cursor.held.bar.assignment?.publicId,
          name: barName(cursor.held.bar),
        };
      if (chosenSpan) return chosenSpan;
    }
    return drawn?.person === person.publicId ? drawn.plan : null;
  }
  // A memoised row keeps its drawing while its plan says the same.
  const kept = useRef(new Map<string, { key: string; plan: Plan | null }>());
  function stablePlan(person: ScheduledPerson) {
    const plan = planFor(person);
    const key = JSON.stringify(plan);
    const last = kept.current.get(person.publicId);
    if (last?.key === key) return last.plan;
    kept.current.set(person.publicId, { key, plan });
    return plan;
  }

  return (
    <div className="space-y-2 p-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          intent="action"
          size="sm"
          leadingIcon={<ChevronLeft aria-hidden="true" size={15} className="rtl:rotate-180" />}
          onClick={() => props.onChange({ start: addDays(start, -7 * weeks) })}
        >
          {t("board.earlier")}
        </Button>
        <Button intent="action" size="sm" onClick={() => props.onChange({ start: undefined })}>
          {t("board.today")}
        </Button>
        <Button
          intent="action"
          size="sm"
          trailingIcon={<ChevronRight aria-hidden="true" size={15} className="rtl:rotate-180" />}
          onClick={() => props.onChange({ start: addDays(start, 7 * weeks) })}
        >
          {t("board.later")}
        </Button>
        <span className="text-xs font-semibold tabular-nums">
          {t("board.range", { from: date(start), to: date(days.at(-1) as string) })}
        </span>
        {!phone && (
          <div className="ms-auto flex gap-1">
            {([2, 4] as const).map((count) => (
              <Button
                key={count}
                intent="action"
                size="sm"
                pressed={weeks === count}
                onClick={() => props.onChange({ weeks: count === 2 ? 2 : undefined })}
              >
                {t(`board.weeks${count}`)}
              </Button>
            ))}
          </div>
        )}
      </div>
      <p className="text-xs text-[var(--color-text-muted)]">
        {t(readOnly ? "board.hintRead" : phone ? "board.hintPhone" : "board.hint")}
      </p>
      <ul
        aria-label={t("board.legend")}
        className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--color-text-muted)]"
      >
        {(["day", "night", "rotation"] as const).map((pattern) => (
          <li key={pattern} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn("h-3 w-5 rounded-[var(--radius-sm)]", patterns[pattern])}
            />
            {t(`board.pattern.${pattern}`)}
          </li>
        ))}
      </ul>
      <output aria-label={t("board.status")} className="sr-only">
        {said}
      </output>
      <div
        ref={scroller}
        role="grid"
        aria-label={t("board.label")}
        onKeyDown={keys}
        style={
          {
            // A phone's two weeks fill whatever the page leaves them.
            "--day": phone
              ? "calc((100cqw - var(--names)) / var(--days))"
              : weeks === 2
                ? "60px"
                : "30px",
            "--days": days.length,
            "--names": phone ? "5rem" : "11rem",
          } as React.CSSProperties
        }
        // What is focused comes to rest clear of the names and the dates, which stay in place.
        className="@container scroll-pt-11 [scroll-padding-inline-start:var(--names)] max-h-[calc(100dvh-15rem)] min-h-40 overflow-auto overscroll-x-contain rounded-[var(--radius-md)] border border-[var(--color-border)] select-none"
      >
        <div className="w-max">
          <div role="row" className="sticky top-0 z-40 flex bg-[var(--color-surface-2)]">
            <div
              role="columnheader"
              className="sticky start-0 z-10 w-[var(--names)] shrink-0 bg-[var(--color-surface-2)] px-2 py-1 text-xs font-semibold"
            >
              {t("list.name")}
            </div>
            {days.map((value) => (
              <div
                key={value}
                role="columnheader"
                aria-label={short(value)}
                className={cn(
                  "w-[var(--day)] shrink-0 py-1 text-center text-[11px] leading-tight tabular-nums max-md:text-[8px]",
                  value === today &&
                    "bg-[var(--color-primary-soft)] font-semibold text-[var(--color-primary)]",
                )}
              >
                <span aria-hidden="true" className="block">
                  {initialDayName(new Date(`${value}T00:00:00`).getDay())}
                </span>
                <span aria-hidden="true" className="block">
                  {Number(value.slice(8))}
                </span>
              </div>
            ))}
          </div>
          {people.map((person, index) => (
            <BoardRow
              key={person.publicId}
              person={person}
              index={index}
              start={start}
              count={days.length}
              shifts={shifts}
              read={read}
              plan={stablePlan(person)}
              ticked={props.ticked.has(person.publicId)}
              onTick={tickPerson}
              onOpen={openPerson}
              locked={assignment.locked}
              cursorDay={index === row ? day : null}
              cameFrom={index === row && Boolean(cursor?.opened)}
              readOnly={readOnly}
              onDay={placeCursor}
              onChoose={chooseDay}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

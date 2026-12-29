import { nightRunsInto, type Repeats, type ShiftDay } from "@/features/company-shifts";
import { addDays, daysBetween, weekdayOf } from "@/shared/lib/date-edge";

import type { HoursChange } from "./hours-change";
import {
  type HoursList,
  type HoursSet,
  type PreviewPeriod,
  type Span,
  spanOn,
} from "./hours-over-time";
import { MINIMUM_REST_HOURS, restBetween } from "./rest";

interface Hours {
  days: ShiftDay[];
  worksOnHolidays: boolean;
}

type Period = Span<Hours>;

/** A set of hours as far as the rule of which applies needs it. */
interface DatedSet extends Hours {
  startsOn: string;
  endsOn: string | null;
  cancelledAt: string | null;
}

/** Dates in a row on which other hours would apply than before. */
interface Stretch {
  startsOn: string;
  endsOn: string | null;
  before: Hours;
  after: Hours;
  /** The days of the week its dates have, when not all. */
  weekdays: number[] | null;
}

const dayText = (day: ShiftDay | undefined) =>
  !day || day.kind === "off"
    ? "off"
    : [day.kind, ...day.periods.map(({ start, end }) => `${start}-${end}`)].join(" ");

const hoursText = ({ days, worksOnHolidays }: Hours) =>
  [...days.map(dayText), String(worksOnHolidays)].join();

/** `from`, and the later dates where a period begins or one has ended. */
const startsFrom = (periods: { startsOn: string; endsOn: string | null }[], from: string) =>
  [
    ...new Set([
      from,
      ...periods
        .flatMap(({ startsOn, endsOn }) =>
          endsOn === null ? [startsOn] : [startsOn, addDays(endsOn, 1)],
        )
        .filter((date) => date > from),
    ]),
  ].sort();

/** A Rotation's days meet each person on dates of their own, so all of them count. */
function weekdaysIn(startsOn: string, endsOn: string | null, repeats: Repeats) {
  const length = endsOn === null ? 7 : daysBetween(startsOn, endsOn) + 1;
  if (repeats === "rotation" || length >= 7) {
    return null;
  }
  return Array.from({ length }, (_, day) => weekdayOf(addDays(startsOn, day)));
}

/** Whether a day that the stretch has would be worked differently. */
export const daysDiffer = ({ before, after, weekdays }: Stretch) =>
  before.days.length !== after.days.length ||
  before.days.some(
    (day, index) =>
      (weekdays?.includes(index) ?? true) && dayText(day) !== dayText(after.days[index]),
  );

/** The server's periods of a previewed change; null when they name hours not loaded here. */
export function previewLine(list: HoursList, preview: PreviewPeriod[], added: Hours) {
  const line: Period[] = [];
  for (const { startsOn, endsOn, hoursPublicId } of preview) {
    const hours =
      hoursPublicId === null ? added : list.items.find((set) => set.publicId === hoursPublicId);
    if (!hours) {
      return null;
    }
    line.push({ startsOn, endsOn, hours });
  }
  return line;
}

/** Where two lines differ, from `today`, cut at every first and last day of either. */
export function differences(
  before: Period[],
  after: Period[],
  today: string,
  repeats: Repeats,
): Stretch[] {
  const starts = startsFrom([...before, ...after], today);
  const found: Stretch[] = [];
  for (const [index, startsOn] of starts.entries()) {
    const next = starts[index + 1];
    const stretch = {
      startsOn,
      endsOn: next ? addDays(next, -1) : null,
      before: spanOn(before, startsOn),
      after: spanOn(after, startsOn),
      weekdays: null,
    };
    if (hoursText(stretch.before) === hoursText(stretch.after)) {
      continue;
    }
    const last = found.at(-1);
    const joins =
      last?.endsOn === addDays(startsOn, -1) &&
      hoursText(last.before) === hoursText(stretch.before) &&
      hoursText(last.after) === hoursText(stretch.after);
    if (last && joins) {
      last.endsOn = stretch.endsOn;
    } else {
      found.push(stretch);
    }
  }
  return found
    .map((stretch) => ({
      ...stretch,
      weekdays: weekdaysIn(stretch.startsOn, stretch.endsOn, repeats),
    }))
    .filter(
      (stretch) =>
        daysDiffer(stretch) || stretch.before.worksOnHolidays !== stretch.after.worksOnHolidays,
    );
}

/** The days that change alike, of those given; none when the cycle's length changes. */
export function dayChanges(before: ShiftDay[], after: ShiftDay[], weekdays: number[] | null) {
  const changed = new Map<string, { days: number[]; before: ShiftDay; after: ShiftDay }>();
  if (before.length !== after.length) {
    return [];
  }
  for (const [index, old] of before.entries()) {
    const next = after[index];
    if (!next || dayText(old) === dayText(next) || weekdays?.includes(index) === false) {
      continue;
    }
    const key = `${dayText(old)}>${dayText(next)}`;
    const group = changed.get(key) ?? { days: [], before: old, after: next };
    group.days.push(index);
    changed.set(key, group);
  }
  return [...changed.values()];
}

/**
 * Planned sets that would apply on no date at all. One of the same first day as the change is what
 * the change takes the place of, and is not named.
 */
export function stoppedSets(list: HoursList, preview: PreviewPeriod[], startsOn: string) {
  const applies = (periods: PreviewPeriod[], set: HoursSet) =>
    periods.some((period) => period.hoursPublicId === set.publicId);
  return list.items.filter(
    (set) =>
      set.state === "SCHEDULED" &&
      set.startsOn !== startsOn &&
      applies(list.periods, set) &&
      !applies(preview, set),
  );
}

const inForce = <Set extends DatedSet>(sets: Set[]) =>
  sets.filter((set) => set.cancelledAt === null);

/**
 * The server's rule of which set applies: the latest first day wins, on the same first day the
 * temporary set, and the earliest lasting set also covers earlier dates. Only for wording: what
 * may be saved is the server's to say.
 */
export function hoursOn<Set extends DatedSet>(sets: Set[], date: string): Set {
  const ordered = inForce(sets).sort(
    (a, b) =>
      a.startsOn.localeCompare(b.startsOn) || Number(a.endsOn !== null) - Number(b.endsOn !== null),
  );
  const found =
    ordered
      .filter((set) => set.startsOn <= date && (set.endsOn === null || date <= set.endsOn))
      .at(-1) ?? ordered.find((set) => set.endsOn === null);
  if (!found) {
    throw new Error("A Shift has no lasting hours");
  }
  return found;
}

/** The line the sets give from `today`, by the rule above. */
export function lineOfSets(sets: DatedSet[], today: string): Period[] {
  const starts = startsFrom(inForce(sets), today);
  return starts.map((startsOn, index) => {
    const next = starts[index + 1];
    return { startsOn, endsOn: next ? addDays(next, -1) : null, hours: hoursOn(sets, startsOn) };
  });
}

/** Where a week's old night runs into the next day: the first time after the change. */
export function firstClash(sets: DatedSet[], change: HoursChange, today: string) {
  const { startsOn, endsOn = null, days, worksOnHolidays } = change;
  const added = { startsOn, endsOn, days, worksOnHolidays, cancelledAt: null };
  const after = [
    ...sets.filter((set) => set.startsOn !== startsOn || (endsOn !== null && set.endsOn === null)),
    added,
  ];
  for (const date of startsFrom(inForce(after), today)) {
    const eve = addDays(date, -1);
    const [old, next] = [hoursOn(after, eve), hoursOn(after, date)];
    const last = old.days[weekdayOf(eve)];
    const first = next.days[weekdayOf(date)];
    if (old === next || !last || last.kind === "off" || !first || first.kind === "off") {
      continue;
    }
    const [end, start] = [last.periods.at(-1)?.end, first.periods[0]?.start];
    if (nightRunsInto(last, first) && end && start) {
      // Which of the two days the hours being typed decide: only that one can be advised.
      const typed = old === added ? "night" : next === added ? "start" : null;
      return { eve, date, end, start, typed } as const;
    }
  }
  return undefined;
}

/** The first day of another change that lies inside a temporary one. */
export const startingInside = (sets: DatedSet[], { startsOn, endsOn }: HoursChange) =>
  endsOn === undefined
    ? undefined
    : startsFrom(inForce(sets), startsOn).find((date) =>
        sets.some(
          (set) =>
            set.cancelledAt === null && set.startsOn === date && date > startsOn && date <= endsOn,
        ),
      );

/**
 * Short rest in a week where one set of hours now gives way to another, told only where the change
 * makes those two days meet. A Rotation's days that meet depend on each person.
 */
export function newShortRests(before: Period[], after: Period[], today: string) {
  return after.flatMap(({ startsOn: date, hours }) => {
    const eve = addDays(date, -1);
    const old = spanOn(after, eve);
    const [last, first] = [old.days[weekdayOf(eve)], hours.days[weekdayOf(date)]];
    const rest = restBetween(last, first);
    const unchanged =
      dayText(last) === dayText(spanOn(before, eve).days[weekdayOf(eve)]) &&
      dayText(first) === dayText(spanOn(before, date).days[weekdayOf(date)]);
    const short = rest !== null && rest < MINIMUM_REST_HOURS * 60;
    const inOneSet = hoursText(old) === hoursText(hours);
    return date >= today && short && !unchanged && !inOneSet ? [{ eve, date, rest }] : [];
  });
}

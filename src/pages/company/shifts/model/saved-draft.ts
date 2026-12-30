import {
  isNight,
  newShiftDraft,
  type Period,
  type Repeats,
  type ShiftDay,
  type ShiftDraft,
} from "@/features/company-shifts";

interface SavedHours {
  days: ShiftDay[];
  repeats: Repeats;
  worksOnHolidays: boolean;
}

const same = (a: Period[], b: Period[]) => JSON.stringify(a) === JSON.stringify(b);

/** The periods most of the days work, the first of them on a tie. */
function commonest(days: ShiftDay[], fallback: Period[]): Period[] {
  const counted = new Map<string, { periods: Period[]; count: number }>();
  for (const day of days) {
    if (day.kind === "off") continue;
    const key = JSON.stringify(day.periods);
    const found = counted.get(key);
    if (found) found.count += 1;
    else counted.set(key, { periods: day.periods, count: 1 });
  }
  return [...counted.values()].sort((a, b) => b.count - a.count)[0]?.periods ?? fallback;
}

/**
 * The form filled from saved hours, giving back the same days. A week's usual hours are those most
 * working days share. A Rotation of days, then nights, then days off is read as its counts, with
 * other days set by hand; any other cycle is kept day by day.
 */
export function draftFromSaved({ days, repeats, worksOnHolidays }: SavedHours): ShiftDraft {
  const draft = { ...newShiftDraft(), repeats, worksOnHolidays };
  if (repeats === "week") {
    const usual = commonest(days, draft.usual);
    const week = days.map((day) =>
      day.kind === "off"
        ? { off: true, place: "onsite" as const, hours: "usual" as const }
        : {
            off: false,
            place: day.kind,
            hours: same(day.periods, usual) ? ("usual" as const) : day.periods,
          },
    );
    return { ...draft, usual, week };
  }

  const shape = days.map((day) => (day.kind === "off" ? "o" : isNight(day) ? "n" : "d")).join("");
  const counted = /^d*n*o*$/.test(shape);
  const countOf = (letter: string) => shape.split(letter).length - 1;
  const usual = commonest(
    days.filter((day) => !isNight(day)),
    draft.usual,
  );
  const night = commonest(days.filter(isNight), draft.night);
  const pattern = counted
    ? { on: String(countOf("d")), nights: String(countOf("n")), off: String(countOf("o")) }
    : { on: String(days.length), nights: "0", off: "0" };

  const cycle = draft.cycle.map((_, index) => {
    const day = days[index];
    if (!day) {
      return null;
    }
    if (day.kind === "off") {
      return counted ? null : { off: true, place: "onsite" as const, hours: "usual" as const };
    }
    // The set the day would follow: the night hours only where the counts put a night.
    const follows = counted && isNight(day) ? "night" : "usual";
    const hours = same(day.periods, isNight(day) ? night : usual)
      ? isNight(day)
        ? ("night" as const)
        : ("usual" as const)
      : day.periods;
    const followed = day.kind === "onsite" && hours === follows;
    return followed ? null : { off: false, place: day.kind, hours };
  });
  return { ...draft, usual, night, pattern, cycle };
}

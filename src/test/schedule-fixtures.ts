import type { companyScheduleOperations, OperationResult } from "@/shared/api";

export type FixtureDay = OperationResult<
  typeof companyScheduleOperations.mySchedule
>["days"][number];
type Period = FixtureDay["periods"][number];

export const cairo: FixtureDay["branch"] = {
  publicId: "3f0c5a0e-1b1d-4c55-9a53-0d6f4a7b9c11",
  name: "Cairo",
  nameLanguage: "en",
  secondName: "القاهرة",
  deleted: false,
};

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** A period on a clock that is UTC, so its instants read as its times. */
export function period(date: string, start: string, end: string, more: Partial<Period> = {}) {
  const endsNextDay = end <= start;
  return {
    start,
    end,
    startsNextDay: false,
    endsNextDay,
    startsAt: `${date}T${start}:00.000Z`,
    endsAt: `${endsNextDay ? addDays(date, 1) : date}T${end}:00.000Z`,
    startMoved: false,
    endMoved: false,
    ...more,
  };
}

export function scheduleDay(date: string, more: Partial<FixtureDay> = {}): FixtureDay {
  const kind = more.kind ?? "work";
  const works = kind === "work";
  return {
    date,
    kind,
    place: works ? "onsite" : null,
    timeZone: "UTC",
    branch: cairo,
    periods: works ? [period(date, "09:00", "17:00")] : [],
    shift: null,
    holidays: [],
    changed: false,
    corrected: false,
    clockChanged: false,
    ...more,
  };
}

/** Every date from `from` to `to`, each as `change` words it, else a day at the office. */
export function scheduleDays(
  from: string,
  to: string,
  change: (date: string) => Partial<FixtureDay> = () => ({}),
) {
  const days: FixtureDay[] = [];
  for (let date = from; date <= to; date = addDays(date, 1))
    days.push(scheduleDay(date, change(date)));
  return days;
}

export const schedulePerson = {
  publicId: "e4827627-311b-4fe2-a73d-387967af596f",
  name: "Sara Ahmed",
  employeeCode: "EMP-1",
  branch: cairo,
  department: {
    publicId: "9d0c5a0e-1b1d-4c55-9a53-0d6f4a7b9c22",
    name: "Finance",
    nameLanguage: "en" as const,
    secondName: "المالية",
    deleted: false,
  },
  today: "2027-04-27",
  timeZone: "UTC",
};

/** The team read of someone nobody reports to, which the menu asks for on every Company page. */
export const noTeam = {
  from: "2027-01-01",
  to: "2027-01-01",
  items: [],
  meta: { mode: "page", page: 1, pageSize: 1, totalItems: 0, totalPages: 0 },
};

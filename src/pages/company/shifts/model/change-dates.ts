import type { ShiftDay } from "./shift-week";

/** The answer to "When should this start?". */
export interface When {
  kind: "today" | "date" | "while";
  from?: string;
  to?: string;
}

/** What only the dates themselves show; the rest is the server's to refuse. */
export interface DateProblem {
  code: "missing" | "past" | "before";
}

export interface ChangeDates {
  startsOn: string;
  endsOn?: string;
}

/** A change of hours as it is sent. */
export interface HoursChange extends ChangeDates {
  days: ShiftDay[];
  worksOnHolidays: boolean;
}

interface ReadDates {
  dates?: ChangeDates;
  from?: DateProblem;
  to?: DateProblem;
}

/** The dates a change is for, or what is wrong with each. `today` is the Company's. */
export function changeDates(when: When, today: string): ReadDates {
  if (when.kind === "today") {
    return { dates: { startsOn: today } };
  }
  const { from, to } = when;
  if (!from) {
    return { from: { code: "missing" } };
  }
  if (from < today) {
    return { from: { code: "past" } };
  }
  if (when.kind === "date") {
    return { dates: { startsOn: from } };
  }
  if (!to) {
    return { to: { code: "missing" } };
  }
  if (to < from) {
    return { to: { code: "before" } };
  }
  return { dates: { startsOn: from, endsOn: to } };
}

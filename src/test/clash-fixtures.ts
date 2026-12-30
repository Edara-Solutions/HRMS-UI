/**
 * As the server answers: a Monday night that runs into a Tuesday 05:00 start, on 4 and 5 January
 * 2027.
 */
export const mondayNight = {
  start: { date: "2027-01-04", time: "22:00" },
  end: { date: "2027-01-05", time: "06:00" },
};
export const tuesdayEarly = {
  start: { date: "2027-01-05", time: "05:00" },
  end: { date: "2027-01-05", time: "13:00" },
};

export const clash = (changed: "earlier" | "later" | "both" = "later") => ({
  earlier: mondayNight,
  later: tuesdayEarly,
  changed,
  overlap: { start: tuesdayEarly.start, end: mondayNight.end },
  earliestStart: mondayNight.end,
});

export const clashProblem = (invalidParams: string[], total = 1) => ({
  invalidParams,
  code: "WORK_PERIODS_CLASH",
  clashes: [clash()],
  clashesTotal: total,
});

const codeMessages: Partial<Record<string, string>> = {
  HOLIDAY_STARTED: "error.started",
  HOLIDAY_OVER: "error.over",
  HOLIDAY_CANCELLED: "error.cancelled",
  HOLIDAY_STARTS_IN_PAST: "error.startsOnPast",
  HOLIDAY_ENDS_IN_PAST: "error.endsOnPast",
  HOLIDAY_DATES_OUT_OF_ORDER: "error.before",
  HOLIDAY_TOO_LONG: "error.long",
  HOLIDAY_OUTSIDE_YEAR: "error.outsideYear",
  HOLIDAY_CORRECTED: "error.corrected",
  HOLIDAY_NOT_STARTED: "error.notStarted",
  HOLIDAY_NOT_PAST: "error.notPast",
};

/** The text of a refusal by its code, else by the field it names; none where it says neither. */
export function refusalKey(code: string | undefined, fields: readonly string[]) {
  const named = code && codeMessages[code];
  if (named) return named;
  if (fields.includes("branchPublicIds")) return "error.branchesRefused";
  if (fields.includes("secondName") || fields.includes("name")) return "error.nameRefused";
  return undefined;
}

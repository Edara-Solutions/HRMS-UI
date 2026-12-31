import { nameLanguageOf } from "@/shared/i18n";

import { type DateRange, dayCount } from "./calendar";

export interface HolidayDraft {
  name: string;
  secondName: string;
  startsOn: string;
  endsOn: string;
  wholeCompany: boolean;
  branches: readonly string[];
  /** Why a past day is being changed; asked only of a correction. */
  reason: string;
}

export const NAME_LIMIT = 120;
const DAYS_LIMIT = 366;

export const newDraft = (range?: DateRange): HolidayDraft => ({
  name: "",
  secondName: "",
  startsOn: range?.startsOn ?? "",
  endsOn: range?.endsOn ?? "",
  wholeCompany: true,
  branches: [],
  reason: "",
});

export const draftOf = (holiday: {
  name: string;
  secondName: string | null;
  startsOn: string;
  endsOn: string;
  wholeCompany: boolean;
  branches: readonly { publicId: string }[];
}): HolidayDraft => ({
  name: holiday.name,
  secondName: holiday.secondName ?? "",
  startsOn: holiday.startsOn,
  endsOn: holiday.endsOn,
  wholeCompany: holiday.wholeCompany,
  branches: holiday.branches.map((branch) => branch.publicId),
  reason: "",
});

export type HolidayProblems = Partial<{
  name: "required";
  secondName: "language";
  startsOn: "required" | "past";
  endsOn: "required" | "past" | "before" | "long";
  branches: "required";
}>;

/** What only the typed values show; the rest is the server's to refuse. `today` is the Company's. */
export function problemsOf(
  draft: HolidayDraft,
  today: string,
  running = false,
  corrects = false,
): HolidayProblems {
  const problems: HolidayProblems = {};
  const name = draft.name.trim();
  const secondName = draft.secondName.trim();
  if (!name) problems.name = "required";
  if (name && secondName && nameLanguageOf(name) === nameLanguageOf(secondName))
    problems.secondName = "language";
  if (!draft.startsOn) problems.startsOn = "required";
  else if (!running && !corrects && draft.startsOn < today) problems.startsOn = "past";
  if (!draft.endsOn) problems.endsOn = "required";
  else if (draft.startsOn && draft.endsOn < draft.startsOn) problems.endsOn = "before";
  else if (running && !corrects && draft.endsOn < today) problems.endsOn = "past";
  else if (draft.startsOn && dayCount(draft.startsOn, draft.endsOn) > DAYS_LIMIT)
    problems.endsOn = "long";
  if (!draft.wholeCompany && draft.branches.length === 0) problems.branches = "required";
  return problems;
}

export const bodyOf = (draft: HolidayDraft) => ({
  name: draft.name.trim(),
  secondName: draft.secondName.trim() || null,
  startsOn: draft.startsOn,
  endsOn: draft.endsOn,
  wholeCompany: draft.wholeCompany,
  ...(draft.wholeCompany ? {} : { branchPublicIds: [...draft.branches] }),
});

const comparable = (draft: HolidayDraft) => {
  const body = bodyOf(draft);
  return JSON.stringify({ ...body, branchPublicIds: body.branchPublicIds?.sort() });
};

export const isSameDraft = (a: HolidayDraft, b: HolidayDraft) => comparable(a) === comparable(b);

/**
 * Whether saving the draft changes a day before today, which only a correction may. `stored` is
 * the holiday as it is, or null for a new one. A running one may still change its last day.
 */
export function isCorrection(draft: HolidayDraft, stored: HolidayDraft | null, today: string) {
  const startsPast = draft.startsOn !== "" && draft.startsOn < today;
  if (!stored) return startsPast;
  if (stored.endsOn < today) return true;
  if (isSameDraft(draft, stored)) return false;
  if (stored.startsOn >= today) return startsPast;
  return !isSameDraft({ ...draft, endsOn: stored.endsOn }, stored) || draft.endsOn < today;
}

/** Typed work that closing the form would lose. Days picked for a new holiday are not. */
export const isUnsaved = (draft: HolidayDraft, opened: HolidayDraft | null) =>
  Boolean(draft.reason.trim()) ||
  (opened
    ? !isSameDraft(draft, opened)
    : Boolean(draft.name.trim() || draft.secondName.trim()) || !draft.wholeCompany);

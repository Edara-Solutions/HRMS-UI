import { z } from "zod";

import { type EntryNames, nameLanguageOf } from "@/shared/i18n";

/** The two name fields every catalog form extends; messages are error codes. */
export const entryNameShape = {
  name: z.string().trim().min(1, "required").max(120, "tooLong"),
  secondName: z.string().trim().max(120, "tooLong"),
};

export interface EntryNameValues {
  name: string;
  secondName: string;
}

export function checkEntryNameLanguages(values: EntryNameValues, context: z.RefinementCtx) {
  const { name, secondName } = values;
  if (name && secondName && nameLanguageOf(name) === nameLanguageOf(secondName))
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["secondName"], message: "language" });
}

export const entryNamesSchema = z.object(entryNameShape).superRefine(checkEntryNameLanguages);

export function entryNameDraft({ name, secondName }: EntryNameValues) {
  return secondName ? { name, secondName } : { name };
}

/** Only the changed names; an emptied second name is cleared with null. */
export function entryNamePatch(
  values: EntryNameValues,
  dirty: Partial<Record<keyof EntryNameValues, boolean>>,
) {
  const patch: { name?: string; secondName?: string | null } = {};
  if (dirty.name) patch.name = values.name;
  if (dirty.secondName) patch.secondName = values.secondName || null;
  return patch;
}

const comparable = (name: string) => name.trim().toLowerCase();

/**
 * The server's duplicate refusal does not say which name clashed. `others` leaves out the entry
 * being edited.
 */
export function refusedNameField(
  names: { name: string; secondName?: string | null },
  others: readonly EntryNames[],
): keyof EntryNameValues {
  const taken = new Set(
    others.flatMap((entry) => [entry.name, entry.secondName ?? ""]).map(comparable),
  );
  return names.secondName &&
    taken.has(comparable(names.secondName)) &&
    !taken.has(comparable(names.name))
    ? "secondName"
    : "name";
}

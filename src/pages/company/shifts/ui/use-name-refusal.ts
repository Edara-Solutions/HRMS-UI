import { useTranslation } from "react-i18next";

import { type NameRefusal, useDuplicateName } from "@/features/company-entry-names";
import { readRefusedFields } from "@/features/company-shifts";
import type { EntryNames } from "@/shared/i18n";

import { refusedShiftFields } from "../api/company-shifts";

/** A save refused for one of a Shift's two names: taken by another Shift, or not accepted. */
export function useNameRefusal(
  shifts: ReadonlyArray<EntryNames & { publicId: string }> | undefined,
  editedPublicId: string,
) {
  const { t } = useTranslation("organization");
  const duplicate = useDuplicateName(shifts, editedPublicId, t("shifts.duplicate"));
  return {
    refuse: duplicate.refuse,
    clear: duplicate.clear,
    /** `error` is that of the save under way, so its refusal goes when the save is tried again. */
    of(error: unknown): NameRefusal | null {
      const about = readRefusedFields(refusedShiftFields(error));
      const field = (["name", "secondName"] as const).find((name) => about[name]);
      return field ? { field, message: t("shifts.error.nameRefused") } : duplicate.refusal;
    },
  };
}

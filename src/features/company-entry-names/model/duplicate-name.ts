import { useState } from "react";

import { OperationRefusal } from "@/shared/api";
import type { EntryNames } from "@/shared/i18n";

import { type EntryNameValues, refusedNameField } from "./entry-names-form";

export interface NameRefusal {
  field: keyof EntryNameValues;
  /** Already translated. */
  message: string;
}

/**
 * A save refused as a duplicate name (409). The field that clashed is worked out on each render,
 * so a refetched list corrects it.
 */
export function useDuplicateName(
  entries: ReadonlyArray<EntryNames & { publicId: string }> | undefined,
  editedPublicId: string,
  message: string,
) {
  const [submitted, setSubmitted] = useState<{ name: string; secondName?: string | null } | null>(
    null,
  );
  const others = entries?.filter((entry) => entry.publicId !== editedPublicId) ?? [];
  const refusal: NameRefusal | null = submitted && {
    field: refusedNameField(submitted, others),
    message,
  };
  return {
    refusal,
    /** True when the failed save was a duplicate name, which the fields now show. */
    refuse(error: unknown, names: { name?: string; secondName?: string | null }) {
      if (!(error instanceof OperationRefusal) || error.status !== 409) return false;
      setSubmitted({ name: names.name ?? "", secondName: names.secondName });
      return true;
    },
    clear: () => setSubmitted(null),
  };
}

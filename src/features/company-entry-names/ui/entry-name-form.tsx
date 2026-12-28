import { zodResolver } from "@hookform/resolvers/zod";
import { FormProvider, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";

import type { NameRefusal } from "../model/duplicate-name";
import {
  entryNameDraft,
  entryNamePatch,
  entryNamesSchema,
  type EntryNameValues,
} from "../model/entry-names-form";
import { EntryNameFields } from "./entry-name-fields";

interface EntryNameFormProps {
  idPrefix: string;
  /** Already translated, as are the other two texts. */
  label: string;
  requiredMessage: string;
  saveLabel: string;
  initial?: { name: string; secondName: string | null };
  busy: boolean;
  /** The entry may not be saved just now. */
  saveDisabled?: boolean;
  /** A server refusal that belongs on a name field. */
  refusal?: NameRefusal | null;
  focusSecondName?: boolean;
  onCancel: () => void;
  onSubmit: (
    draft: ReturnType<typeof entryNameDraft>,
    patch: ReturnType<typeof entryNamePatch>,
  ) => void;
}

/** The dialog form of a catalog entry that has only its names. */
export function EntryNameForm({
  idPrefix,
  label,
  requiredMessage,
  saveLabel,
  initial,
  busy,
  saveDisabled = false,
  refusal,
  focusSecondName,
  onCancel,
  onSubmit,
}: EntryNameFormProps) {
  const { t } = useTranslation("organization");
  const form = useForm<EntryNameValues>({
    resolver: zodResolver(entryNamesSchema),
    // Fields nobody typed in follow the record as it is read again.
    values: { name: initial?.name ?? "", secondName: initial?.secondName ?? "" },
    resetOptions: { keepDirtyValues: true },
  });
  const { isDirty, dirtyFields } = form.formState;
  const canSave = !busy && !saveDisabled && (!initial || isDirty);

  return (
    <FormProvider {...form}>
      <form
        noValidate
        className="mt-4 space-y-4"
        onSubmit={form.handleSubmit((values) => {
          if (canSave) onSubmit(entryNameDraft(values), entryNamePatch(values, dirtyFields));
        })}
      >
        <EntryNameFields
          idPrefix={idPrefix}
          label={label}
          requiredMessage={requiredMessage}
          busy={busy}
          refusal={refusal}
          focusSecondName={focusSecondName}
        />
        <div className="flex flex-wrap justify-end gap-2">
          <Button intent="dismissive" onClick={onCancel} disabled={busy}>
            {t("state.cancel")}
          </Button>
          <Button type="submit" intent="cta" isLoading={busy} disabled={!canSave}>
            {saveLabel}
          </Button>
        </div>
      </form>
    </FormProvider>
  );
}

import { zodResolver } from "@hookform/resolvers/zod";
import { FormProvider, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";

import {
  entryNameDraft,
  EntryNameFields,
  entryNamePatch,
  entryNamesSchema,
  type EntryNameValues,
  type NameRefusal,
} from "@/features/company-entry-names";
import { Button } from "@/shared/ui/button";

import type { DepartmentDraft, DepartmentPatch } from "../api/company-departments";

interface DepartmentFormProps {
  initial?: { name: string; secondName: string | null };
  busy: boolean;
  /** A server refusal that belongs on a name field. */
  refusal?: NameRefusal | null;
  focusSecondName?: boolean;
  onCancel: () => void;
  onSubmit: (draft: DepartmentDraft, patch: DepartmentPatch) => void;
}

export function DepartmentForm({
  initial,
  busy,
  refusal,
  focusSecondName,
  onCancel,
  onSubmit,
}: DepartmentFormProps) {
  const { t } = useTranslation("organization");
  const form = useForm<EntryNameValues>({
    resolver: zodResolver(entryNamesSchema),
    defaultValues: { name: initial?.name ?? "", secondName: initial?.secondName ?? "" },
  });
  const { isDirty, dirtyFields } = form.formState;
  const canSave = !busy && (!initial || isDirty);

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
          idPrefix="department"
          label={t("departments.field.name")}
          requiredMessage={t("departments.error.required")}
          busy={busy}
          refusal={refusal}
          focusSecondName={focusSecondName}
        />
        <div className="flex flex-wrap justify-end gap-2">
          <Button intent="dismissive" onClick={onCancel} disabled={busy}>
            {t("state.cancel")}
          </Button>
          <Button type="submit" intent="cta" isLoading={busy} disabled={!canSave}>
            {t("departments.save")}
          </Button>
        </div>
      </form>
    </FormProvider>
  );
}

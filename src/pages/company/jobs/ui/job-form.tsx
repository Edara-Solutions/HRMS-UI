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

import type { JobDraft, JobPatch } from "../api/company-jobs";

interface JobFormProps {
  initial?: { name: string; secondName: string | null };
  busy: boolean;
  /** A server refusal that belongs on a name field. */
  refusal?: NameRefusal | null;
  focusSecondName?: boolean;
  onCancel: () => void;
  onSubmit: (draft: JobDraft, patch: JobPatch) => void;
}

export function JobForm({
  initial,
  busy,
  refusal,
  focusSecondName,
  onCancel,
  onSubmit,
}: JobFormProps) {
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
          idPrefix="job"
          label={t("jobs.field.name")}
          requiredMessage={t("jobs.error.required")}
          busy={busy}
          refusal={refusal}
          focusSecondName={focusSecondName}
        />
        <div className="flex flex-wrap justify-end gap-2">
          <Button intent="dismissive" onClick={onCancel} disabled={busy}>
            {t("state.cancel")}
          </Button>
          <Button type="submit" intent="cta" isLoading={busy} disabled={!canSave}>
            {t("jobs.save")}
          </Button>
        </div>
      </form>
    </FormProvider>
  );
}

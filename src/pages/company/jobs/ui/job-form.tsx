import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import type { JobDraft } from "../api/company-jobs";

const jobForm = z.object({
  name: z.string().trim().min(1, "required").max(120, "tooLong"),
});

interface JobFormProps {
  initial?: JobDraft;
  busy: boolean;
  /** A translated server refusal that belongs on the name field, such as a duplicate name. */
  nameError?: string | null;
  onCancel: () => void;
  onSubmit: (draft: JobDraft) => void;
}

export function JobForm({ initial, busy, nameError, onCancel, onSubmit }: JobFormProps) {
  const { t } = useTranslation("organization");
  const form = useForm<z.infer<typeof jobForm>>({
    resolver: zodResolver(jobForm),
    defaultValues: { name: initial?.name ?? "" },
  });
  const ruleError = form.formState.errors.name?.message;
  const error = ruleError ? t(`jobs.error.${ruleError}`) : nameError;
  const canSave = !busy && (!initial || form.formState.isDirty);

  return (
    <form
      noValidate
      className="mt-4 space-y-4"
      onSubmit={form.handleSubmit((draft) => {
        if (canSave) onSubmit(draft);
      })}
    >
      <div className="space-y-1.5">
        <Label htmlFor="job-name">{t("jobs.field.name")}</Label>
        <Input
          id="job-name"
          disabled={busy}
          maxLength={120}
          required
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "job-name-error" : undefined}
          {...form.register("name")}
        />
        {error && (
          <p id="job-name-error" className="text-xs text-[var(--color-danger)]">
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button intent="dismissive" onClick={onCancel} disabled={busy}>
          {t("state.cancel")}
        </Button>
        <Button type="submit" intent="cta" isLoading={busy} disabled={!canSave}>
          {t("jobs.save")}
        </Button>
      </div>
    </form>
  );
}

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import type { DepartmentDraft } from "../api/company-departments";

const departmentForm = z.object({
  name: z.string().trim().min(1, "required").max(120, "tooLong"),
});

interface DepartmentFormProps {
  initial?: DepartmentDraft;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (draft: DepartmentDraft) => void;
}

export function DepartmentForm({ initial, busy, onCancel, onSubmit }: DepartmentFormProps) {
  const { t } = useTranslation("organization");
  const form = useForm<z.infer<typeof departmentForm>>({
    resolver: zodResolver(departmentForm),
    defaultValues: { name: initial?.name ?? "" },
  });
  const error = form.formState.errors.name?.message;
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
        <Label htmlFor="department-name">{t("departments.field.name")}</Label>
        <Input
          id="department-name"
          disabled={busy}
          maxLength={120}
          required
          aria-invalid={error !== undefined}
          aria-describedby={error ? "department-name-error" : undefined}
          {...form.register("name")}
        />
        {error && (
          <p id="department-name-error" className="text-xs text-[var(--color-danger)]">
            {t(`departments.error.${error}`)}
          </p>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button intent="dismissive" onClick={onCancel} disabled={busy}>
          {t("state.cancel")}
        </Button>
        <Button type="submit" intent="cta" isLoading={busy} disabled={!canSave}>
          {t("departments.save")}
        </Button>
      </div>
    </form>
  );
}

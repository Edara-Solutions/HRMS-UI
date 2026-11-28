import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { Button } from "@/shared/ui/button";
import { CountrySelect } from "@/shared/ui/country-select";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { StateSelect } from "@/shared/ui/state-select";
import type { BranchDraft, BranchPatch } from "../api/company-branches";

const branchField = z.string().trim().min(1, "required").max(120, "tooLong");
const branchFormSchema = z.object({ name: branchField, city: branchField, country: branchField });
const fields = ["name", "country", "city"] as const;

interface BranchFormProps {
  initial?: BranchDraft;
  busy: boolean;
  editable: boolean;
  onCancel: () => void;
  onSubmit: (draft: BranchDraft, patch: BranchPatch) => void;
}

export function BranchForm({ initial, busy, editable, onCancel, onSubmit }: BranchFormProps) {
  const { t } = useTranslation("organization");
  const form = useForm<BranchDraft>({
    resolver: zodResolver(branchFormSchema),
    defaultValues: {
      name: initial?.name ?? "",
      city: initial?.city ?? "",
      country: initial?.country ?? "",
    },
  });

  const { dirtyFields } = form.formState;
  const changed = fields.some((field) => dirtyFields[field]);
  const country = useWatch({ control: form.control, name: "country" });
  const disabled = !editable || busy;

  function submit(draft: BranchDraft) {
    if (!editable || busy || (initial && !changed)) return;
    const patch: BranchPatch = {};
    for (const field of fields) {
      if (dirtyFields[field]) patch[field] = draft[field];
    }
    onSubmit(draft, patch);
  }

  return (
    <form noValidate className="mt-4 space-y-4" onSubmit={form.handleSubmit(submit)}>
      {fields.map((field) => {
        const error = form.formState.errors[field]?.message;
        const id = `branch-${field}`;
        const inputProps = {
          id,
          disabled,
          "aria-invalid": error !== undefined,
          "aria-describedby": error ? `${id}-error` : undefined,
        };
        return (
          <div key={field} className="space-y-1.5">
            <Label htmlFor={id}>
              {t(field === "city" ? "branches.field.region" : `branches.field.${field}`)}
            </Label>
            {field === "name" ? (
              <Input {...inputProps} maxLength={120} required {...form.register(field)} />
            ) : (
              <Controller
                name={field}
                control={form.control}
                render={({ field: { value, onChange, onBlur, ref } }) =>
                  field === "country" ? (
                    <CountrySelect
                      {...inputProps}
                      value={value}
                      onBlur={onBlur}
                      ref={ref}
                      onValueChange={(next) => {
                        if (next === value) return;
                        onChange(next);
                        form.setValue("city", "", { shouldDirty: true });
                      }}
                      placeholder={t("branches.location.selectCountry")}
                      loadingPlaceholder={t("branches.location.loadingCountries")}
                      unavailablePlaceholder={t("branches.location.noCountries")}
                      searchPlaceholder={t("branches.location.searchCountries")}
                      emptyMessage={t("branches.location.noCountries")}
                    />
                  ) : (
                    <StateSelect
                      key={country}
                      {...inputProps}
                      country={country}
                      value={value}
                      onValueChange={onChange}
                      onBlur={onBlur}
                      ref={ref}
                      placeholder={t(
                        country
                          ? "branches.location.selectRegion"
                          : "branches.location.chooseCountry",
                      )}
                      loadingPlaceholder={t("branches.location.loadingRegions")}
                      searchPlaceholder={t("branches.location.searchRegions")}
                      emptyMessage={t("branches.location.noRegions")}
                      fallback={
                        <Input
                          {...inputProps}
                          value={value}
                          onChange={onChange}
                          onBlur={onBlur}
                          ref={ref}
                          maxLength={120}
                          required
                          placeholder={t("branches.location.enterCity")}
                        />
                      }
                    />
                  )
                }
              />
            )}
            {error && (
              <p id={`${id}-error`} className="text-xs text-[var(--color-danger)]">
                {t(`branches.error.${error}`)}
              </p>
            )}
          </div>
        );
      })}
      <div className="flex flex-wrap justify-end gap-2">
        <Button intent="dismissive" onClick={onCancel} disabled={busy}>
          {t("state.cancel")}
        </Button>
        <Button
          type="submit"
          intent="cta"
          isLoading={busy}
          disabled={!editable || busy || (initial !== undefined && !changed)}
        >
          {t("branches.save")}
        </Button>
      </div>
    </form>
  );
}

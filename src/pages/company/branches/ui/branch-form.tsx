import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { Button } from "@/shared/ui/button";
import { CountrySelect } from "@/shared/ui/country-select";
import { InfoTip } from "@/shared/ui/info-tip";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { StateSelect } from "@/shared/ui/state-select";
import { TimeZoneSelect } from "@/shared/ui/time-zone-select";

import type { BranchDraft, BranchPatch } from "../api/company-branches";

const branchField = z.string().trim().min(1, "required").max(120, "tooLong");
const branchFormSchema = z.object({
  name: branchField,
  city: branchField,
  country: branchField,
  timeZone: z.string().nullable(),
});
const fields = ["name", "country", "city"] as const;

interface BranchFormProps {
  initial?: BranchDraft;
  busy: boolean;
  editable: boolean;
  /** Support access can read the timezone but not change it. */
  zoneLocked?: boolean;
  onCancel: () => void;
  onSubmit: (draft: BranchDraft, patch: BranchPatch) => void;
}

export function BranchForm({
  initial,
  busy,
  editable,
  zoneLocked = false,
  onCancel,
  onSubmit,
}: BranchFormProps) {
  const { t } = useTranslation("organization");
  const form = useForm<BranchDraft>({
    resolver: zodResolver(branchFormSchema),
    defaultValues: {
      name: initial?.name ?? "",
      city: initial?.city ?? "",
      country: initial?.country ?? "",
      timeZone: initial?.timeZone ?? null,
    },
  });

  const { dirtyFields } = form.formState;
  const changed = fields.some((field) => dirtyFields[field]) || Boolean(dirtyFields.timeZone);
  const country = useWatch({ control: form.control, name: "country" });
  const disabled = !editable || busy;

  function submit(draft: BranchDraft) {
    if (!editable || busy || (initial && !changed)) return;
    const patch: BranchPatch = {};
    for (const field of fields) {
      if (dirtyFields[field]) patch[field] = draft[field];
    }
    if (dirtyFields.timeZone) patch.timeZone = draft.timeZone ?? null;
    const { timeZone, ...place } = draft;
    onSubmit(timeZone ? { ...place, timeZone } : place, patch);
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
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5">
          <Label htmlFor="branch-timeZone">{t("branches.field.timeZone")}</Label>
          <InfoTip label={t("branches.timeZone.infoLabel")}>{t("branches.timeZone.info")}</InfoTip>
        </div>
        <Controller
          name="timeZone"
          control={form.control}
          render={({ field }) => (
            <TimeZoneSelect
              id="branch-timeZone"
              value={field.value ?? null}
              onChange={field.onChange}
              inheritLabel={t("branches.timeZone.inherit")}
              placeholder={t("timeZone.choose")}
              searchPlaceholder={t("timeZone.search")}
              emptyText={t("timeZone.empty")}
              disabled={disabled || zoneLocked}
              aria-describedby={zoneLocked ? "branch-timeZone-locked" : undefined}
            />
          )}
        />
        {zoneLocked ? (
          <p id="branch-timeZone-locked" className="text-xs text-[var(--color-text-muted)]">
            {t("timeZone.delegateReadOnly")}
          </p>
        ) : null}
      </div>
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

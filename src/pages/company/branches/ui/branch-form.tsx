import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, FormProvider, useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import {
  checkEntryNameLanguages,
  entryNameDraft,
  EntryNameFields,
  entryNamePatch,
  entryNameShape,
  type NameRefusal,
} from "@/features/company-entry-names";
import { Button } from "@/shared/ui/button";
import { CountrySelect } from "@/shared/ui/country-select";
import { InfoTip } from "@/shared/ui/info-tip";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { StateSelect } from "@/shared/ui/state-select";
import { TimeZoneSelect } from "@/shared/ui/time-zone-select";

import type { BranchDraft, BranchPatch } from "../api/company-branches";

const branchField = z.string().trim().min(1, "required").max(120, "tooLong");
const branchFormSchema = z
  .object({
    ...entryNameShape,
    city: branchField,
    country: branchField,
    timeZone: z.string().nullable(),
    streetAddress: z.string().trim().max(255, "tooLong"),
  })
  .superRefine(checkEntryNameLanguages);
type BranchFormValues = z.infer<typeof branchFormSchema>;
const fields = ["country", "city"] as const;

interface BranchFormProps {
  initial?: {
    name: string;
    secondName: string | null;
    city: string;
    country: string;
    timeZone: string | null;
    streetAddress: string | null;
  };
  busy: boolean;
  /** A server refusal that belongs on a name field. */
  refusal?: NameRefusal | null;
  focusSecondName?: boolean;
  /** The entry may not be saved just now. */
  saveDisabled?: boolean;
  /** Support access can read the timezone but not change it. */
  zoneLocked?: boolean;
  onCancel: () => void;
  onSubmit: (draft: BranchDraft, patch: BranchPatch) => void;
}

export function BranchForm({
  initial,
  busy,
  saveDisabled = false,
  zoneLocked = false,
  refusal,
  focusSecondName,
  onCancel,
  onSubmit,
}: BranchFormProps) {
  const { t } = useTranslation("organization");
  const form = useForm<BranchFormValues>({
    resolver: zodResolver(branchFormSchema),
    // Fields nobody typed in follow the record as it is read again.
    values: {
      name: initial?.name ?? "",
      secondName: initial?.secondName ?? "",
      city: initial?.city ?? "",
      country: initial?.country ?? "",
      timeZone: initial?.timeZone ?? null,
      streetAddress: initial?.streetAddress ?? "",
    },
    resetOptions: { keepDirtyValues: true },
  });

  const { dirtyFields, isDirty } = form.formState;
  const country = useWatch({ control: form.control, name: "country" });
  const street = useWatch({ control: form.control, name: "streetAddress" });
  const disabled = busy;
  const streetError = form.formState.errors.streetAddress;

  function submit(values: BranchFormValues) {
    if (saveDisabled || busy || (initial && !isDirty)) return;
    const { city, country, timeZone, streetAddress } = values;
    const patch: BranchPatch = entryNamePatch(values, dirtyFields);
    for (const field of fields) {
      if (dirtyFields[field]) patch[field] = values[field];
    }
    if (dirtyFields.timeZone) patch.timeZone = timeZone;
    if (dirtyFields.streetAddress) patch.streetAddress = streetAddress || null;
    const draft: BranchDraft = { ...entryNameDraft(values), city, country };
    if (timeZone) draft.timeZone = timeZone;
    if (streetAddress) draft.streetAddress = streetAddress;
    onSubmit(draft, patch);
  }

  return (
    <FormProvider {...form}>
      <form noValidate className="mt-4 space-y-4" onSubmit={form.handleSubmit(submit)}>
        <EntryNameFields
          idPrefix="branch"
          label={t("branches.field.name")}
          requiredMessage={t("branches.error.required")}
          busy={busy}
          disabled={disabled}
          refusal={refusal}
          focusSecondName={focusSecondName}
        />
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
              {error && (
                <p id={`${id}-error`} role="alert" className="text-xs text-[var(--color-danger)]">
                  {t(`branches.error.${error}`)}
                </p>
              )}
            </div>
          );
        })}
        <div className="space-y-1.5">
          <Label htmlFor="branch-streetAddress">{t("branches.field.streetAddress")}</Label>
          <Input
            id="branch-streetAddress"
            disabled={disabled}
            maxLength={255}
            dir={street ? "auto" : undefined}
            aria-invalid={streetError !== undefined}
            aria-describedby={streetError ? "branch-streetAddress-error" : undefined}
            {...form.register("streetAddress")}
          />
          {streetError && (
            <p
              id="branch-streetAddress-error"
              role="alert"
              className="text-xs text-[var(--color-danger)]"
            >
              {t("branches.error.streetTooLong")}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <Label htmlFor="branch-timeZone">{t("branches.field.timeZone")}</Label>
            <InfoTip label={t("branches.timeZone.infoLabel")}>
              {t("branches.timeZone.info")}
            </InfoTip>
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
            disabled={saveDisabled || busy || (initial !== undefined && !isDirty)}
          >
            {t("branches.save")}
          </Button>
        </div>
      </form>
    </FormProvider>
  );
}

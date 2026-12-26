import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Save, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { CompanyBranchPicker } from "@/features/company-branch-picker";
import { CompanyDepartmentPicker } from "@/features/company-department-picker";
import { CompanyJobPicker } from "@/features/company-job-picker";
import { CompanyLevelPicker } from "@/features/company-level-picker";
import { useCompanyAccess, useCompanyMutationRecovery } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { formatCalendarDate, todayCalendarDate } from "@/shared/lib/format-date";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { EnumSelect } from "@/shared/ui/enum-select";
import { InfoTip } from "@/shared/ui/info-tip";
import { Input } from "@/shared/ui/input";
import { JobTitle } from "@/shared/ui/job-title";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";
import { employmentNoteMaxLength } from "@/widgets/employment-history";

import { personQueries, personRoots, updatePerson } from "../api/person";
import {
  buildPersonUpdate,
  changesAssignment,
  deletedAssignmentsToReplace,
  employmentTypes,
  type HeldField,
  isFormerStatus,
  isPersonField,
  isReactivation,
  mayBreakOwnerContinuity,
  personFormSchema,
  type PersonFormValues,
  type PersonRecord,
  type PersonTarget,
  returnDateProblem,
  statusOptionsFor,
  toPersonForm,
  workLocations,
} from "../model/person";
import { CompanyPersonPicker } from "./company-person-picker";

const textFields = ["firstName", "lastName", "email", "employeeCode", "phone", "hireDate"] as const;
const ltrFields: readonly string[] = ["email", "employeeCode", "phone", "hireDate"];

interface Feedback {
  tone: "status" | "alert";
  message: string;
}

const heldReferences = [
  { reference: "branch", label: "branches.field.branch" },
  { reference: "department", label: "departments.field.department" },
] as const;

export function PersonProfileForm({
  person,
  target,
}: {
  person: PersonRecord;
  target: PersonTarget;
}) {
  const { t } = useTranslation("people");
  const { t: tOrganization } = useTranslation("organization");
  const access = useCompanyAccess();
  const locale = usePreferencesStore((state) => state.locale);
  const recover = useCompanyMutationRecovery();
  const queryClient = useQueryClient();
  const userPublicId = access.user?.publicId ?? "";
  const availability = access.availability("PATCH /api/v1/company/users/{publicId}");
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const form = useForm<PersonFormValues>({
    resolver: zodResolver(personFormSchema),
    // A server refresh replaces pristine fields but never discards an unsaved edit.
    values: toPersonForm(person),
    resetOptions: { keepDirtyValues: true },
  });
  const save = useMutation({
    retry: false,
    mutationFn: (body: ReturnType<typeof buildPersonUpdate>) => updatePerson(person.publicId, body),
    onSettled: () =>
      Promise.all(
        personRoots(userPublicId).map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });
  const editable = availability.state === "enabled" && !save.isPending;
  const [status, branchPublicId, departmentPublicId, levelPublicId, jobPublicId, hireDate] =
    form.watch([
      "status",
      "branchPublicId",
      "departmentPublicId",
      "levelPublicId",
      "jobPublicId",
      "hireDate",
    ]);
  const returnProblem = returnDateProblem(person, { status, hireDate });
  const pendingReplacements = deletedAssignmentsToReplace(person, {
    status,
    branchPublicId,
    departmentPublicId,
    levelPublicId,
    jobPublicId,
  });
  const blockedByRehire = pendingReplacements.length > 0 || returnProblem !== null;
  // The rehire guard explains itself first; a server refusal naming the field comes second.
  function heldError(field: HeldField, catalog: "branches" | "departments" | "levels" | "jobs") {
    if (pendingReplacements.includes(field)) return tOrganization(`${catalog}.error.replace`);
    if (form.formState.errors[field]) return tOrganization(`${catalog}.error.rejected`);
    return undefined;
  }
  const terminationError = form.formState.errors.terminationDate?.message;
  // An ongoing assignment change takes effect on a date: today on the employee's clock unless HR
  // backdates it. A return or a leaving already carries its own date.
  const today = todayCalendarDate(person.effectiveTimeZone);
  const datesAssignment =
    changesAssignment(form.formState.dirtyFields) &&
    !isFormerStatus(status) &&
    !isReactivation(person.status, status);
  const effectiveDateRejected = form.formState.errors.assignmentEffectiveDate !== undefined;
  function contactError(field: "managerPublicId" | "hrPublicId") {
    return form.formState.errors[field] ? t("reporting.rejected") : undefined;
  }
  const noteError = form.formState.errors.terminationNote?.message;

  async function submit(values: PersonFormValues) {
    setFeedback(null);
    if (deletedAssignmentsToReplace(person, values).length > 0) return;
    if (returnDateProblem(person, values)) return;
    const update = buildPersonUpdate(values, form.formState.dirtyFields, person);
    if (Object.keys(update).length === 0) {
      setFeedback({ tone: "status", message: t("person.noChanges") });
      return;
    }
    try {
      const saved = await save.mutateAsync(update);
      queryClient.setQueryData(personQueries(userPublicId, person.publicId).person.queryKey, saved);
      form.reset(toPersonForm(saved));
      setFeedback({ tone: "status", message: t("person.saved") });
    } catch (error) {
      const outcome = await recover(error);
      if (outcome.kind === "invalid")
        for (const field of outcome.fields)
          if (isPersonField(field)) form.setError(field, { message: "rejected" });
      const message =
        outcome.kind === "refused" &&
        mayBreakOwnerContinuity(target, { kind: "update", status: update.status })
          ? t("refusal.owner-continuity")
          : t(`outcome.${outcome.kind}`);
      setFeedback({ tone: "alert", message });
    }
  }

  if (availability.state === "hidden")
    return (
      <Card as="section" aria-labelledby="person-details">
        <CardHeader>
          <CardTitle id="person-details">{t("person.details")}</CardTitle>
        </CardHeader>
        <CardContent className="p-[18px]">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
            {textFields.map((name) => (
              <div key={name} className="min-w-0 space-y-1">
                <dt className="text-xs text-[var(--color-text-muted)]">{t(`field.${name}`)}</dt>
                <dd className="break-words" dir={ltrFields.includes(name) ? "ltr" : undefined}>
                  {toPersonForm(person)[name] || t("person.notProvided")}
                </dd>
              </div>
            ))}
            {heldReferences.map(({ reference, label }) => {
              const held = person[reference];
              if (!held) return null;
              return (
                <div key={reference} className="min-w-0 space-y-1">
                  <dt className="text-xs text-[var(--color-text-muted)]">{tOrganization(label)}</dt>
                  <dd className="flex min-w-0 flex-wrap items-center gap-2 break-words">
                    {entryName(held, locale)}
                    {held.deleted && <Badge>{tOrganization("catalog.deleted")}</Badge>}
                  </dd>
                </div>
              );
            })}
            {(person.level || person.job) && (
              <div className="min-w-0 space-y-1">
                <dt className="text-xs text-[var(--color-text-muted)]">{t("person.jobTitle")}</dt>
                <dd className="break-words">
                  <JobTitle
                    level={person.level}
                    job={person.job}
                    deletedLabel={tOrganization("catalog.deleted")}
                  />
                </dd>
              </div>
            )}
          </dl>
        </CardContent>
      </Card>
    );

  return (
    <Card as="section" aria-labelledby="person-details">
      <CardHeader>
        <CardTitle id="person-details">{t("person.details")}</CardTitle>
      </CardHeader>
      <CardContent className="p-[18px]">
        <form
          noValidate
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          onSubmit={form.handleSubmit(submit)}
        >
          {availability.state === "disabled" && (
            <p className="text-sm text-[var(--color-text-muted)] sm:col-span-2">
              {t(`restriction.${availability.reason}`)}
            </p>
          )}
          {pendingReplacements.length > 0 && (
            <p
              role="status"
              className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[color-mix(in_srgb,var(--color-warning)_45%,var(--color-border))] bg-[var(--color-warning-soft)] p-3 text-sm sm:col-span-2"
            >
              <TriangleAlert
                aria-hidden="true"
                size={16}
                className="mt-0.5 shrink-0 text-[var(--color-warning)]"
              />
              <span>
                {t("person.rehireWarning", { name: `${person.firstName} ${person.lastName}` })}
              </span>
            </p>
          )}
          {textFields.map((name) => {
            const error =
              name === "hireDate" && returnProblem
                ? t(`error.${returnProblem}`, {
                    date: person.terminationDate
                      ? formatCalendarDate(person.terminationDate, locale)
                      : "",
                  })
                : form.formState.errors[name]?.message &&
                  t(`error.${form.formState.errors[name]?.message}`);
            const hint =
              name === "hireDate" && isReactivation(person.status, status) && person.terminationDate
                ? t("person.returnDateHint", {
                    date: formatCalendarDate(person.terminationDate, locale),
                  })
                : undefined;
            return (
              <div key={name} className="space-y-1.5">
                <Label htmlFor={`person-${name}`}>{t(`field.${name}`)}</Label>
                <Input
                  id={`person-${name}`}
                  type={name === "hireDate" ? "date" : name === "email" ? "email" : "text"}
                  dir={ltrFields.includes(name) ? "ltr" : undefined}
                  disabled={!editable}
                  aria-invalid={error !== undefined}
                  aria-describedby={
                    error ? `person-${name}-error` : hint ? `person-${name}-hint` : undefined
                  }
                  {...form.register(name)}
                />
                {error ? (
                  <p id={`person-${name}-error`} className="text-xs text-[var(--color-danger)]">
                    {error}
                  </p>
                ) : (
                  hint && (
                    <p
                      id={`person-${name}-hint`}
                      className="text-xs text-[var(--color-text-muted)]"
                    >
                      {hint}
                    </p>
                  )
                )}
              </div>
            );
          })}
          <Controller
            name="branchPublicId"
            control={form.control}
            render={({ field }) => (
              <CompanyBranchPicker
                id="person-branch"
                value={field.value}
                held={person.branch}
                onChange={field.onChange}
                error={heldError("branchPublicId", "branches")}
                disabled={!editable || access.facts.supportDelegate}
              />
            )}
          />
          <Controller
            name="departmentPublicId"
            control={form.control}
            render={({ field }) => (
              <CompanyDepartmentPicker
                id="person-department"
                value={field.value}
                held={person.department}
                onChange={field.onChange}
                error={heldError("departmentPublicId", "departments")}
                disabled={!editable || access.facts.supportDelegate}
              />
            )}
          />
          <Controller
            name="levelPublicId"
            control={form.control}
            render={({ field }) => (
              <CompanyLevelPicker
                id="person-level"
                value={field.value}
                held={person.level}
                onChange={field.onChange}
                error={heldError("levelPublicId", "levels")}
                disabled={!editable || access.facts.supportDelegate}
              />
            )}
          />
          <Controller
            name="jobPublicId"
            control={form.control}
            render={({ field }) => (
              <CompanyJobPicker
                id="person-job"
                value={field.value}
                held={person.job}
                onChange={field.onChange}
                error={heldError("jobPublicId", "jobs")}
                disabled={!editable || access.facts.supportDelegate}
              />
            )}
          />
          <Controller
            name="managerPublicId"
            control={form.control}
            render={({ field }) => (
              <CompanyPersonPicker
                id="person-manager"
                role="manager"
                value={field.value}
                held={person.manager}
                subjectPublicId={person.publicId}
                onChange={field.onChange}
                error={contactError("managerPublicId")}
                disabled={!editable || access.facts.supportDelegate}
                hint={
                  <InfoTip label={t("reporting.manager.helpLabel")}>
                    {t("reporting.manager.help")}
                  </InfoTip>
                }
              />
            )}
          />
          <Controller
            name="hrPublicId"
            control={form.control}
            render={({ field }) => (
              <CompanyPersonPicker
                id="person-hr"
                role="hr"
                value={field.value}
                held={person.hr}
                subjectPublicId={person.publicId}
                onChange={field.onChange}
                error={contactError("hrPublicId")}
                disabled={!editable || access.facts.supportDelegate}
                hint={
                  <InfoTip label={t("reporting.hr.helpLabel")}>{t("reporting.hr.help")}</InfoTip>
                }
              />
            )}
          />
          {datesAssignment && !access.facts.supportDelegate && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <Label htmlFor="person-assignmentEffectiveDate">
                  {t("field.assignmentEffectiveDate")}
                </Label>
                <InfoTip label={t("assignments.effectiveHelpLabel")}>
                  {t("assignments.effectiveHelp")}
                </InfoTip>
              </div>
              <Input
                id="person-assignmentEffectiveDate"
                type="date"
                dir="ltr"
                max={today}
                disabled={!editable}
                aria-invalid={effectiveDateRejected}
                aria-describedby="person-assignmentEffectiveDate-hint"
                {...form.register("assignmentEffectiveDate")}
              />
              <p
                id="person-assignmentEffectiveDate-hint"
                className={
                  effectiveDateRejected
                    ? "text-xs text-[var(--color-danger)]"
                    : "text-xs text-[var(--color-text-muted)]"
                }
              >
                {effectiveDateRejected
                  ? t("assignments.effectiveRejected")
                  : t("assignments.effectiveHint")}
              </p>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="person-status">{t("field.status")}</Label>
            <Controller
              control={form.control}
              name="status"
              render={({ field }) => (
                <EnumSelect
                  id="person-status"
                  value={field.value}
                  disabled={!editable}
                  aria-describedby={target.isLastUsableOwner ? "person-status-note" : undefined}
                  options={statusOptionsFor(target).map((value) => ({
                    value,
                    label: t(`status.${value}`),
                  }))}
                  onValueChange={(value) => {
                    field.onChange(value);
                    // A return starts a new Employment Period: offer today as its first day, and
                    // take the offer back if the return is undone.
                    if (isReactivation(person.status, value))
                      form.setValue("hireDate", todayCalendarDate(person.effectiveTimeZone), {
                        shouldDirty: true,
                      });
                    else if (isFormerStatus(person.status)) form.resetField("hireDate");
                  }}
                />
              )}
            />
            {target.isLastUsableOwner && (
              <p id="person-status-note" className="text-xs text-[var(--color-text-muted)]">
                {t("restriction.last-usable-owner")}
              </p>
            )}
          </div>
          {isFormerStatus(status) && (
            <div className="space-y-1.5">
              <Label htmlFor="person-terminationDate">{t("field.terminationDate")}</Label>
              <Input
                id="person-terminationDate"
                type="date"
                dir="ltr"
                disabled={!editable}
                aria-invalid={terminationError !== undefined}
                aria-describedby={terminationError ? "person-terminationDate-error" : undefined}
                {...form.register("terminationDate")}
              />
              {terminationError && (
                <p id="person-terminationDate-error" className="text-xs text-[var(--color-danger)]">
                  {t(`error.${terminationError}`)}
                </p>
              )}
            </div>
          )}
          {isFormerStatus(status) && (
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="person-terminationNote">{t("field.terminationNote")}</Label>
              <Textarea
                id="person-terminationNote"
                rows={3}
                maxLength={employmentNoteMaxLength}
                disabled={!editable}
                aria-invalid={noteError !== undefined}
                aria-describedby={
                  noteError ? "person-terminationNote-error" : "person-terminationNote-hint"
                }
                {...form.register("terminationNote")}
              />
              {noteError ? (
                <p id="person-terminationNote-error" className="text-xs text-[var(--color-danger)]">
                  {t(`error.${noteError}`)}
                </p>
              ) : (
                <p
                  id="person-terminationNote-hint"
                  className="text-xs text-[var(--color-text-muted)]"
                >
                  {t("person.terminationNoteHint")}
                </p>
              )}
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="person-employmentType">{t("field.employmentType")}</Label>
            <Controller
              control={form.control}
              name="employmentType"
              render={({ field }) => (
                <EnumSelect
                  id="person-employmentType"
                  value={field.value ?? "NONE"}
                  disabled={!editable}
                  options={[
                    { value: "NONE", label: t("person.notSet") },
                    ...employmentTypes.map((value) => ({
                      value,
                      label: t(`employmentType.${value}`),
                    })),
                  ]}
                  onValueChange={(value) => field.onChange(value === "NONE" ? null : value)}
                />
              )}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="person-workLocation">{t("field.workLocation")}</Label>
            <Controller
              control={form.control}
              name="workLocation"
              render={({ field }) => (
                <EnumSelect
                  id="person-workLocation"
                  value={field.value ?? "NONE"}
                  disabled={!editable}
                  options={[
                    { value: "NONE", label: t("person.notSet") },
                    ...workLocations.map((value) => ({ value, label: t(`workLocation.${value}`) })),
                  ]}
                  onValueChange={(value) => field.onChange(value === "NONE" ? null : value)}
                />
              )}
            />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[var(--color-border)] pt-4 sm:col-span-2">
            {availability.state === "enabled" && (
              <Button
                type="submit"
                intent="cta"
                leadingIcon={<Save aria-hidden="true" size={15} />}
                isLoading={save.isPending}
                disabled={save.isPending || blockedByRehire}
              >
                {t("person.save")}
              </Button>
            )}
          </div>
          <p
            role={feedback?.tone === "alert" ? "alert" : "status"}
            className="min-h-5 text-sm sm:col-span-2"
          >
            {feedback?.message}
          </p>
        </form>
      </CardContent>
    </Card>
  );
}

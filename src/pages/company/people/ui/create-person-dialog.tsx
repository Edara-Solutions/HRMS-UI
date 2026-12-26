import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { companyBranchesQuery, CompanyBranchPicker } from "@/features/company-branch-picker";
import { CompanyDepartmentPicker } from "@/features/company-department-picker";
import { CompanyJobPicker } from "@/features/company-job-picker";
import { CompanyLevelPicker, companyLevelsQuery } from "@/features/company-level-picker";
import { useCompanyAccess, useCompanyMutationRecovery } from "@/shared/api";
import { todayCalendarDate } from "@/shared/lib/format-date";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogDescription, DialogTitle, useDialogIds } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import { createPerson, employeeCodePreviewQuery, rosterRoot } from "../api/people";

const createSchema = z.object({
  firstName: z.string().trim().min(1, "required").max(120, "tooLong"),
  lastName: z.string().trim().min(1, "required").max(120, "tooLong"),
  email: z.string().trim().min(1, "required").max(255, "tooLong").email("email"),
  employeeCode: z.string().trim().max(50, "tooLong"),
  phone: z.string().trim().max(50, "tooLong"),
  hireDate: z.string().trim().min(1, "required"),
  branchPublicId: z.string().uuid().nullable(),
  departmentPublicId: z.string().uuid().nullable(),
  levelPublicId: z.string().uuid().nullable(),
  jobPublicId: z.string().uuid().nullable(),
});

type CreateValues = z.infer<typeof createSchema>;
const fields = ["firstName", "lastName", "email", "employeeCode", "phone", "hireDate"] as const;
const ltrFields: readonly (keyof CreateValues)[] = ["email", "employeeCode", "phone", "hireDate"];

function isCreateField(name: string): name is (typeof fields)[number] {
  return fields.some((field) => field === name);
}

interface CreatePersonDialogProps {
  open: boolean;
  onClose: () => void;
}

export function CreatePersonDialog({ open, onClose }: CreatePersonDialogProps) {
  const { t } = useTranslation("people");
  const { t: tOrganization } = useTranslation("organization");
  const { titleId, descriptionId } = useDialogIds();
  const navigate = useNavigate();
  const access = useCompanyAccess();
  const recover = useCompanyMutationRecovery();
  const queryClient = useQueryClient();
  const userPublicId = access.user?.publicId ?? "";
  const [failure, setFailure] = useState<string | null>(null);
  const preview = useQuery({ ...employeeCodePreviewQuery(userPublicId), enabled: open });
  const branches = useQuery({
    ...companyBranchesQuery(userPublicId),
    enabled: open && access.availability("GET /api/v1/company/branches").state === "enabled",
  });

  /**
   * "Today" for a new hire is read on their effective timezone: the picked Branch's own zone,
   * else the Company's (also for no Branch).
   */
  function hireDayFor(branchPublicId: string | null): string {
    const branch = branches.data?.items.find((item) => item.publicId === branchPublicId);
    return todayCalendarDate(branch?.timeZone ?? access.user?.companyTimeZone);
  }

  const emptyValues = (): CreateValues => ({
    firstName: "",
    lastName: "",
    email: "",
    employeeCode: "",
    phone: "",
    hireDate: hireDayFor(null),
    branchPublicId: null,
    departmentPublicId: null,
    levelPublicId: null,
    jobPublicId: null,
  });
  const form = useForm<CreateValues>({
    resolver: zodResolver(createSchema),
    defaultValues: emptyValues(),
  });
  const create = useMutation({
    retry: false,
    mutationFn: createPerson,
    onSettled: () =>
      Promise.all(
        [rosterRoot(userPublicId), companyLevelsQuery(userPublicId).queryKey].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });

  function close() {
    form.reset(emptyValues());
    setFailure(null);
    onClose();
  }

  async function submit(values: CreateValues) {
    setFailure(null);
    try {
      const created = await create.mutateAsync({
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        employeeCode: values.employeeCode || preview.data?.employeeCode || undefined,
        phone: values.phone || undefined,
        hireDate: values.hireDate,
        branchPublicId: values.branchPublicId ?? undefined,
        departmentPublicId: values.departmentPublicId ?? undefined,
        levelPublicId: values.levelPublicId ?? undefined,
        jobPublicId: values.jobPublicId ?? undefined,
      });
      close();
      void navigate({ to: "/company/people/$publicId", params: { publicId: created.publicId } });
    } catch (error) {
      const outcome = await recover(error);
      if (outcome.kind === "invalid")
        for (const field of outcome.fields)
          if (isCreateField(field) || field === "levelPublicId" || field === "jobPublicId")
            form.setError(field, { message: "rejected" });
      setFailure(t(`outcome.${outcome.kind}`));
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      dismissible={!create.isPending}
      titleId={titleId}
      descriptionId={descriptionId}
    >
      <DialogTitle id={titleId}>{t("create.title")}</DialogTitle>
      <DialogDescription id={descriptionId}>{t("create.description")}</DialogDescription>
      <form
        noValidate
        className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2"
        onSubmit={form.handleSubmit(submit)}
      >
        {fields.map((name) => {
          const error = form.formState.errors[name]?.message;
          return (
            <div
              key={name}
              className={name === "email" ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}
            >
              <Label htmlFor={`create-${name}`}>{t(`field.${name}`)}</Label>
              <Input
                id={`create-${name}`}
                type={name === "hireDate" ? "date" : undefined}
                dir={ltrFields.includes(name) ? "ltr" : undefined}
                placeholder={name === "employeeCode" ? preview.data?.employeeCode : undefined}
                aria-invalid={error !== undefined}
                aria-describedby={
                  error
                    ? `create-${name}-error`
                    : name === "employeeCode"
                      ? "create-code-hint"
                      : undefined
                }
                disabled={create.isPending}
                {...form.register(name)}
              />
              {name === "employeeCode" && (
                <p id="create-code-hint" className="text-xs text-[var(--color-text-muted)]">
                  {preview.data ? t("create.codeHint") : t("create.codeUnavailable")}
                </p>
              )}
              {error && (
                <p id={`create-${name}-error`} className="text-xs text-[var(--color-danger)]">
                  {t(`error.${error}`)}
                </p>
              )}
            </div>
          );
        })}
        <Controller
          name="branchPublicId"
          control={form.control}
          render={({ field }) => (
            <CompanyBranchPicker
              id="create-branch"
              value={field.value}
              onChange={(next) => {
                field.onChange(next);
                // The suggested day follows the Branch until the person picks a date themselves.
                if (!form.getFieldState("hireDate").isDirty) {
                  form.setValue("hireDate", hireDayFor(next));
                }
              }}
              disabled={create.isPending}
            />
          )}
        />
        <Controller
          name="departmentPublicId"
          control={form.control}
          render={({ field }) => (
            <CompanyDepartmentPicker
              id="create-department"
              value={field.value}
              onChange={field.onChange}
              disabled={create.isPending}
            />
          )}
        />
        <Controller
          name="levelPublicId"
          control={form.control}
          render={({ field }) => (
            <CompanyLevelPicker
              id="create-level"
              value={field.value}
              onChange={field.onChange}
              error={
                form.formState.errors.levelPublicId
                  ? tOrganization("levels.error.rejected")
                  : undefined
              }
              disabled={create.isPending}
            />
          )}
        />
        <Controller
          name="jobPublicId"
          control={form.control}
          render={({ field }) => (
            <CompanyJobPicker
              id="create-job"
              value={field.value}
              onChange={field.onChange}
              error={
                form.formState.errors.jobPublicId ? tOrganization("jobs.error.rejected") : undefined
              }
              disabled={create.isPending}
            />
          )}
        />
        {failure && (
          <p role="alert" className="text-sm sm:col-span-2">
            {failure}
          </p>
        )}
        <div className="mt-2 flex flex-wrap justify-end gap-2 sm:col-span-2">
          <Button intent="dismissive" onClick={close} disabled={create.isPending}>
            {t("state.cancel")}
          </Button>
          <Button
            type="submit"
            intent="cta"
            isLoading={create.isPending}
            disabled={create.isPending}
          >
            {t("create.submit")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

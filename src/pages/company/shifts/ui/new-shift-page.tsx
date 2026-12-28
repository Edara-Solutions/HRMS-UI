import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { FormProvider, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";

import {
  entryNameDraft,
  entryNamesSchema,
  type EntryNameValues,
} from "@/features/company-entry-names";
import { companyShiftsQuery } from "@/features/company-shifts";
import {
  classifyMutationFailure,
  useCompanyAccess,
  useCompanyMutationRecovery,
} from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { CompanyAccessNotice } from "@/shared/ui/company-access-notice";

import { companyShiftQuery, createShift, refusedShiftFields } from "../api/company-shifts";
import { draftProblems, readRefusedFields } from "../model/shift-week";
import { useShiftDraft } from "../model/use-shift-draft";
import { BackToShifts } from "./back-to-shifts";
import { ClockChoice } from "./clock-choice";
import { DraftWeek } from "./draft-week";
import { keepEnter } from "./keep-enter";
import { LeaveGuard } from "./leave-guard";
import { ShiftFields } from "./shift-fields";
import { useDraftProblems } from "./use-draft-problems";
import { useNameRefusal } from "./use-name-refusal";
import { useSendOnce } from "./use-send-once";

const NAME_INPUTS = "#shift-name, #shift-second-name";

/** Focuses the refused name, or else the first thing said to be wrong. */
function focusProblem(form: HTMLFormElement | null) {
  form
    ?.querySelector<HTMLElement>(`:is(${NAME_INPUTS})[aria-invalid="true"], [data-problem]`)
    ?.focus();
}

export function NewShiftPage() {
  const { t } = useTranslation("organization");
  const access = useCompanyAccess();
  const recover = useCompanyMutationRecovery();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const identity = access.user?.publicId ?? "";
  const form = useShiftDraft();
  const { draft, days } = form;
  const nameForm = useForm<EntryNameValues>({
    resolver: zodResolver(entryNamesSchema),
    defaultValues: { name: "", secondName: "" },
  });
  const { isDirty: namesTyped } = nameForm.formState;
  const { setFocus } = nameForm;
  const dirty = form.dirty || namesTyped;
  const formRef = useRef<HTMLFormElement>(null);
  const saved = useRef(false);
  const create = access.availability("POST /api/v1/company/shifts");
  const mayRead =
    access.availability("GET /api/v1/company/shifts/{shiftPublicId}").state !== "hidden";

  const list = useQuery({
    ...companyShiftsQuery(identity),
    enabled:
      Boolean(identity) && access.availability("GET /api/v1/company/shifts").state !== "hidden",
  });
  const names = useNameRefusal(list.data?.items, "");

  const mutation = useMutation({
    retry: false,
    mutationFn: createShift,
    onSuccess: (created) => {
      if (!mayRead) {
        form.reset();
        nameForm.reset();
        return;
      }
      saved.current = true;
      queryClient.setQueryData(companyShiftQuery(identity, created.publicId).queryKey, created);
    },
    onError: async (error, body) => {
      await recover(error);
      names.refuse(error, body);
    },
    // A save that answered with a failure may still have been made.
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: companyShiftsQuery(identity).queryKey }),
  });

  const signedIn = access.user !== undefined;
  useEffect(() => {
    if (signedIn) setFocus("name");
  }, [signedIn, setFocus]);

  // The locked form lost focus; it can take it again once the save is over. Moving on from
  // here, not from the request, leaves alone someone who left while it was saving.
  const createdId = mutation.data?.publicId;
  useEffect(() => {
    if (mutation.isError) focusProblem(formRef.current);
    if (!mutation.isSuccess) return;
    if (!mayRead) setFocus("name");
    else if (createdId)
      void navigate({ to: "/company/shifts/$publicId", params: { publicId: createdId } });
  }, [mutation.isError, mutation.isSuccess, createdId, mayRead, navigate, setFocus]);

  if (!access.user) return null;

  const { error, variables: sent } = mutation;
  const fields = readRefusedFields(refusedShiftFields(error));
  const nameRefusal = names.of(error);

  const hoursRefused = JSON.stringify(sent?.days) === JSON.stringify(days) ? fields : null;
  const found = draftProblems(form.draft);
  const { hoursFit } = found;
  const checked = useDraftProblems(form, found, hoursRefused);
  const aboutAField = nameRefusal !== null || fields.week || fields.days.length > 0;
  const failure =
    error && !aboutAField ? t(`shifts.outcome.${classifyMutationFailure(error).kind}`) : null;

  const once = useSendOnce(mutation.mutateAsync);

  function save(event: FormEvent) {
    event.preventDefault();
    if (create.state !== "enabled" || once.sending()) return;
    flushSync(() => {
      mutation.reset();
      names.clear();
    });
    // Says what is wrong beside a name and focuses it. That is not at once, so the names are
    // also read here, for the hours to be judged in the same moment.
    void nameForm.handleSubmit(() => {})();
    const typed = entryNamesSchema.safeParse(nameForm.getValues());
    if (!typed.success) return;
    if (found.noWork || !hoursFit) focusProblem(formRef.current);
    else {
      const { repeats, worksOnHolidays } = draft;
      once.send({ ...entryNameDraft(typed.data), repeats, days, worksOnHolidays });
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {mayRead && <BackToShifts />}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="new-shift-title" className="text-2xl font-semibold tracking-tight">
          {t("shifts.new")}
        </h1>
        <ClockChoice />
      </header>
      {access.policy && <CompanyAccessNotice {...access.policy} />}
      {mutation.isSuccess && !dirty && (
        <p role="status" className="text-sm">
          {t("shifts.saved")}
        </p>
      )}
      {create.state === "hidden" ? (
        <p role="alert">{t("shifts.cannotAdd")}</p>
      ) : (
        <form
          ref={formRef}
          noValidate
          aria-labelledby="new-shift-title"
          onSubmit={save}
          onKeyDown={(event) => keepEnter(event, NAME_INPUTS)}
        >
          <fieldset disabled={mutation.isPending} className="min-w-0 space-y-6">
            <div className="grid items-start gap-6 xl:grid-cols-[19rem_minmax(0,1fr)]">
              <FormProvider {...nameForm}>
                <ShiftFields
                  form={form}
                  name={{ busy: mutation.isPending, refusal: nameRefusal }}
                  usualProblem={checked.usualProblem}
                  nightProblem={checked.nightProblem}
                  badCount={found.badCount}
                  badTotal={found.badTotal}
                />
              </FormProvider>
              <div className="min-w-0 space-y-3">
                <DraftWeek form={form} checked={checked} />
              </div>
            </div>
            <div className="space-y-2 border-t border-[var(--color-border)] pt-4">
              {failure && (
                <p role="alert" data-problem tabIndex={-1} className="text-sm">
                  {failure}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  intent="cta"
                  isLoading={mutation.isPending}
                  disabled={create.state !== "enabled"}
                >
                  {t("shifts.save")}
                </Button>
                {mayRead && (
                  <Button
                    intent="dismissive"
                    onClick={() => void navigate({ to: "/company/shifts" })}
                  >
                    {t("state.cancel")}
                  </Button>
                )}
              </div>
            </div>
          </fieldset>
        </form>
      )}
      <LeaveGuard unsaved={() => dirty && !saved.current} saving={mutation.isPending} />
    </div>
  );
}

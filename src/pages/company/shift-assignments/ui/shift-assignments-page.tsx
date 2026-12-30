import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Plus, Users } from "lucide-react";
import { type Ref, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  companyShiftsQuery,
  useCompanyToday,
  useSendOnce,
  useShiftWords,
} from "@/features/company-shifts";
import {
  ContractViolation,
  isCompanyBlocked,
  OperationRefusal,
  useCompanyAccess,
  useCompanyMutationRecovery,
} from "@/shared/api";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { CompanyAccessNotice } from "@/shared/ui/company-access-notice";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { EmptyState } from "@/shared/ui/empty-state";
import { Skeleton } from "@/shared/ui/skeleton";

import { assignmentPreviewRoot, assignShift } from "../api/assign-shift";
import { peopleSchedulesQuery, peopleSchedulesRoot } from "../api/people-schedules";
import {
  type AssignDraft,
  type AssignmentBody,
  draftFor,
  emptyDraft,
  isChanged,
  type ScheduledPerson,
} from "../model/assignment";
import { isFiltered, type ShiftAssignmentsSearch } from "../model/page-search";
import { AssignPanel } from "./assign-panel";
import { LeavePageGuard } from "./assignment-guards";
import { PeopleFilters } from "./people-filters";
import { PeopleList } from "./people-list";
import { useCoversPage } from "./use-covers-page";

interface SaveVariables {
  publicId: string;
  name: string;
  shift: string;
  body: AssignmentBody;
}

/** What was saved, in words that hold for a later or a temporary assignment too. */
function SavedMessage({ saved, ref }: { saved: SaveVariables; ref: Ref<HTMLParagraphElement> }) {
  const { t } = useTranslation("shift-assignments");
  const { date } = useShiftWords();
  const { name, shift, body } = saved;
  const { startsOn, endsOn } = body;
  const values = { name, shift, date: date(startsOn), from: date(startsOn) };
  const kind = !endsOn ? "from" : endsOn === startsOn ? "day" : "span";
  return (
    <p
      ref={ref}
      role="status"
      tabIndex={-1}
      // Stays in sight however far down the list the person was.
      className="sticky bottom-3 z-10 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 text-sm shadow-[var(--shadow-md)]"
    >
      {t(`saved.${kind}`, { ...values, to: endsOn && date(endsOn) })}
    </p>
  );
}

/** Focuses the person's button that is on screen; the list is drawn once for each width. */
function focusPerson(publicId: string) {
  for (const button of document.querySelectorAll<HTMLElement>(`[data-person="${publicId}"]`)) {
    button.focus();
    if (document.activeElement === button) return true;
  }
  return false;
}

export function ShiftAssignmentsPage({ search }: { search: ShiftAssignmentsSearch }) {
  const { t } = useTranslation("shift-assignments");
  const access = useCompanyAccess();
  const recover = useCompanyMutationRecovery();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const identity = access.user?.publicId ?? "";
  const { today } = useCompanyToday(access.user?.companyTimeZone);
  const list = useQuery({
    ...peopleSchedulesQuery(identity, search, today),
    enabled: Boolean(identity),
  });
  const readsShifts = access.availability("GET /api/v1/company/shifts").state === "enabled";
  const shifts = useQuery({ ...companyShiftsQuery(identity), enabled: readsShifts });

  const [chosen, setChosen] = useState<ScheduledPerson | null>(null);
  const [draft, setDraft] = useState<AssignDraft>(emptyDraft);
  /** What was asked for while a changed form was open: another person, or closing it. */
  const [asked, setAsked] = useState<{ person: ScheduledPerson | null } | null>(null);
  const [saved, setSaved] = useState<SaveVariables | null>(null);
  const coversPage = useCoversPage();
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const savedRef = useRef<HTMLParagraphElement>(null);

  const save = useMutation({
    retry: false,
    mutationFn: ({ publicId, body }: SaveVariables) => assignShift({ publicId, body }),
    onSuccess: async (_answer, variables) => {
      // The panel stays until the list shows the new state.
      await queryClient.invalidateQueries({ queryKey: peopleSchedulesRoot(identity) });
      setSaved(variables);
      setChosen(null);
      setDraft(emptyDraft);
      setReturnTo(variables.publicId);
    },
    onError: async (error) => {
      await recover(error);
      // Read again before the failure is said: a Shift or a day may be what changed.
      await Promise.all(
        [
          peopleSchedulesRoot(identity),
          companyShiftsQuery(identity).queryKey,
          assignmentPreviewRoot(identity),
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    },
  });
  const once = useSendOnce(save.mutateAsync);

  useEffect(() => {
    if (returnTo === null) return;
    // Someone who has left the filtered list leaves the focus to the message.
    if (!focusPerson(returnTo)) savedRef.current?.focus();
    setReturnTo(null);
  }, [returnTo]);

  function change(patch: Partial<ShiftAssignmentsSearch>, replace = false) {
    void navigate({
      to: "/company/shift-assignments",
      search: { ...search, page: undefined, ...patch },
      replace,
    });
  }

  // A page that lost its last person gives way to the last one that has people.
  const emptied = list.data && !list.isPlaceholderData && list.data.items.length === 0;
  const lastPage = list.data?.meta.totalPages ?? 0;
  useEffect(() => {
    if (!emptied || !search.page || search.page <= lastPage) return;
    void navigate({
      to: "/company/shift-assignments",
      search: { ...search, page: lastPage > 1 ? lastPage : undefined },
      replace: true,
    });
  }, [emptied, lastPage, search, navigate]);

  if (isCompanyBlocked(list.error)) throw list.error;
  if (list.error instanceof OperationRefusal && [403, 404].includes(list.error.status))
    throw list.error;
  if (!access.user) return null;

  const people = list.data?.items ?? [];
  // As read again when the list has them, so that the form follows their own day.
  const person = chosen && (people.find((item) => item.publicId === chosen.publicId) ?? chosen);
  const dirty = chosen !== null && isChanged(draft, chosen);
  const saving = save.isPending;
  const page = search.page ?? 1;
  const canAddShift = access.availability("POST /api/v1/company/shifts").state === "enabled";
  const readsPeople = access.availability("GET /api/v1/company/users").state === "enabled";

  function open(next: ScheduledPerson | null) {
    save.reset();
    setSaved(null);
    setDraft(next ? draftFor(next) : emptyDraft);
    setAsked(null);
    if (!next && chosen) setReturnTo(chosen.publicId);
    setChosen(next);
  }

  function ask(next: ScheduledPerson | null) {
    if (once.sending() || saving || (next && next.publicId === chosen?.publicId)) return;
    if (dirty) setAsked({ person: next });
    else open(next);
  }

  function listArea() {
    if (list.isPending)
      return (
        <output aria-label={t("list.loading")} className="block space-y-2 p-4">
          {[0, 1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-10 w-full" />
          ))}
        </output>
      );
    if (list.isError)
      return (
        <div role="alert" className="space-y-3 p-4 text-sm">
          <p>{t(list.error instanceof ContractViolation ? "list.unavailable" : "list.failed")}</p>
          {!(list.error instanceof ContractViolation) && (
            <Button intent="action" size="sm" onClick={() => void list.refetch()}>
              {t("list.retry")}
            </Button>
          )}
        </div>
      );
    if (people.length === 0)
      // The filters above offer to clear them.
      return isFiltered(search) ? (
        <EmptyState icon={Users} title={t("list.noMatch")} />
      ) : (
        <EmptyState
          icon={Users}
          title={t("list.empty")}
          description={t("list.emptyHint")}
          action={
            readsPeople ? (
              <Button
                intent="action"
                size="sm"
                onClick={() => void navigate({ to: "/company/people" })}
              >
                {t("list.addPeople")}
              </Button>
            ) : undefined
          }
        />
      );
    return (
      <div className={list.isPlaceholderData ? "opacity-60" : undefined}>
        <PeopleList people={people} chosen={chosen?.publicId} onChoose={ask} />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "mx-auto max-w-7xl",
        person && "lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6",
      )}
    >
      {/* Under a panel that covers the page, nothing can be reached. */}
      {/* Not `invisible`, which a transition on each element delays past the return of focus. */}
      <div className="min-w-0 space-y-5" inert={person !== null && coversPage}>
        <header className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="max-w-2xl text-sm text-[var(--color-text-muted)]">{t("intro")}</p>
        </header>

        {access.policy && <CompanyAccessNotice {...access.policy} />}

        {shifts.data?.items.length === 0 && (
          <Card as="section" className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <h2 className="text-sm font-semibold">{t("noShifts.title")}</h2>
              <p className="text-xs text-[var(--color-text-muted)]">{t("noShifts.hint")}</p>
            </div>
            {canAddShift && (
              <Button
                intent="action"
                size="sm"
                leadingIcon={<Plus aria-hidden="true" size={15} />}
                onClick={() => void navigate({ to: "/company/shifts/new" })}
              >
                {t("noShifts.add")}
              </Button>
            )}
          </Card>
        )}

        <PeopleFilters
          search={search}
          counts={list.data?.counts}
          total={list.data?.meta.totalItems}
          onChange={change}
        />

        <Card
          as="section"
          aria-label={t("list.title")}
          aria-busy={list.isFetching}
          className="min-w-0 overflow-hidden"
        >
          {listArea()}
        </Card>

        {lastPage > 1 && (
          <nav aria-label={t("pagination")} className="flex items-center justify-between gap-3">
            <Button
              intent="action"
              size="sm"
              leadingIcon={<ChevronLeft aria-hidden="true" size={15} className="rtl:rotate-180" />}
              disabled={page <= 1}
              onClick={() => change({ page: page > 2 ? page - 1 : undefined })}
            >
              {t("previous")}
            </Button>
            <span className="text-sm tabular-nums">{t("pageOf", { page, total: lastPage })}</span>
            <Button
              intent="action"
              size="sm"
              trailingIcon={
                <ChevronRight aria-hidden="true" size={15} className="rtl:rotate-180" />
              }
              disabled={page >= lastPage}
              onClick={() => change({ page: page + 1 })}
            >
              {t("next")}
            </Button>
          </nav>
        )}

        {saved && <SavedMessage saved={saved} ref={savedRef} />}
      </div>

      {person && (
        <AssignPanel
          key={person.publicId}
          person={person}
          draft={draft}
          onChange={setDraft}
          saving={saving}
          failed={
            save.isError && save.variables.publicId === person.publicId
              ? { body: save.variables.body, error: save.error }
              : null
          }
          onSave={(body, shift) =>
            once.send({ publicId: person.publicId, name: person.name, shift, body })
          }
          onClose={() => ask(null)}
        />
      )}

      <ConfirmDialog
        open={asked !== null}
        tone="consequential"
        title={t("discard.title")}
        description={t("discard.description", { name: chosen?.name ?? "" })}
        confirmLabel={t("discard.confirm")}
        cancelLabel={t("discard.stay")}
        onClose={() => setAsked(null)}
        onConfirm={() => open(asked?.person ?? null)}
      />
      <LeavePageGuard unsaved={dirty || saving} saving={saving} />
    </div>
  );
}

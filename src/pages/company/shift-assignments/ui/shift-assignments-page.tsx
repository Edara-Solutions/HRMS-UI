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

import {
  assignmentPreviewRoot,
  assignShift,
  assignShiftToMany,
  bulkPreviewRoot,
} from "../api/assign-shift";
import { peopleSchedulesQuery, peopleSchedulesRoot, readEveryone } from "../api/people-schedules";
import {
  type AssignDraft,
  type AssignmentBody,
  draftFor,
  emptyDraft,
  isChanged,
  type ScheduledPerson,
} from "../model/assignment";
import { bulkLimit, type RefusedPerson } from "../model/bulk";
import { isFiltered, type ShiftAssignmentsSearch } from "../model/page-search";
import { choosing, noSelection, type Selection } from "../model/selection";
import { AssignManyPanel, type BulkSave } from "./assign-many-panel";
import { AssignPanel } from "./assign-panel";
import { LeavePageGuard } from "./assignment-guards";
import { type BulkResult, BulkResultPanel } from "./bulk-result-panel";
import { PeopleFilters } from "./people-filters";
import { PeopleList } from "./people-list";
import { SelectionBar } from "./selection-bar";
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

/** One person, those ticked, or nobody. */
type Opened = ScheduledPerson | "many" | null;

type ReturnTo = "bar" | { person: string };

const filtersOf = ({ q, branch, department, shift, only }: ShiftAssignmentsSearch) =>
  JSON.stringify([q, branch, department, shift, only]);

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

  const [chosen, setChosen] = useState<Opened>(null);
  const [selection, setSelection] = useState<Selection>(noSelection);
  const [result, setResult] = useState<BulkResult | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [draft, setDraft] = useState<AssignDraft>(emptyDraft);
  /** What was asked for while a changed form was open: another person, or closing it. */
  const [asked, setAsked] = useState<{ next: Opened } | null>(null);
  const [saved, setSaved] = useState<SaveVariables | null>(null);
  const coversPage = useCoversPage();
  const [returnTo, setReturnTo] = useState<ReturnTo | null>(null);
  const barRef = useRef<HTMLButtonElement>(null);
  /** Whether the open form was asked for from the bar of those ticked. */
  const fromBar = useRef(false);
  const savedRef = useRef<HTMLParagraphElement>(null);

  const save = useMutation({
    retry: false,
    mutationFn: ({ publicId, body }: SaveVariables) => assignShift({ publicId, body }),
    onSuccess: async (_answer, variables) => {
      // The panel stays until the list shows the new state.
      await queryClient.invalidateQueries({ queryKey: peopleSchedulesRoot(identity) });
      setSaved(variables);
      setSelection((before) => choosing(before, [{ publicId: variables.publicId }], false));
      setChosen(null);
      setDraft(emptyDraft);
      setReturnTo({ person: variables.publicId });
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

  const saveMany = useMutation({
    retry: false,
    mutationFn: ({ body }: BulkSave) => assignShiftToMany(body),
    onSuccess: async (answer, { shift, people }) => {
      await queryClient.invalidateQueries({ queryKey: peopleSchedulesRoot(identity) });
      // The server names nobody it does not have, who was still chosen by name.
      const notAssigned = answer.notAssigned.map((refused) => ({
        ...refused,
        name: refused.name ?? people.find((p) => p.publicId === refused.publicId)?.name ?? null,
      }));
      setResult({
        ...answer,
        notAssigned,
        shift,
        people: new Map(people.map((person) => [person.publicId, person])),
      });
      // Those it is done with are no longer ticked; those not assigned stay.
      setSelection((before) => choosing(before, [...answer.assigned, ...answer.unchanged], false));
    },
    onError: async (error) => {
      await recover(error);
      await Promise.all(
        [
          peopleSchedulesRoot(identity),
          companyShiftsQuery(identity).queryKey,
          bulkPreviewRoot(identity),
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    },
  });
  const onceMany = useSendOnce(saveMany.mutateAsync);
  // As the page is filtered now, for an answer that was asked for earlier.
  const filtered = useRef("");
  useEffect(() => {
    filtered.current = filtersOf(search);
  });
  const everyone = useMutation({
    mutationFn: (asked: ShiftAssignmentsSearch) => readEveryone(asked, today),
    onSuccess: (people, asked) => {
      if (filtersOf(asked) !== filtered.current) return;
      setSelection((before) => choosing(before, people, true));
    },
  });
  const [overLimit, setOverLimit] = useState(false);

  useEffect(() => {
    if (returnTo === null) return;
    setReturnTo(null);
    if (returnTo === "bar") {
      if (barRef.current) barRef.current.focus();
      else titleRef.current?.focus({ preventScroll: true });
    } else if (!focusPerson(returnTo.person)) {
      // Someone who has left the filtered list leaves the focus to the message.
      if (savedRef.current) savedRef.current.focus();
      else titleRef.current?.focus({ preventScroll: true });
    }
  }, [returnTo]);

  function change(patch: Partial<ShiftAssignmentsSearch>, replace = false) {
    setOverLimit(false);
    everyone.reset();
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
  const listed = (someone: ScheduledPerson) =>
    people.find((item) => item.publicId === someone.publicId) ?? someone;
  const person = chosen && chosen !== "many" ? listed(chosen) : null;
  const many = chosen === "many";
  const ticked = [...selection.values()].map(listed);
  const open = chosen !== null;
  const dirty =
    result === null &&
    (many ? isChanged(draft, null) : person !== null && isChanged(draft, person));
  const saving = save.isPending || saveMany.isPending;
  // "Fix these" replaces the ticks, so none is taken while there is a result or one on the way.
  const locked = saveMany.isPending || result !== null;
  const page = search.page ?? 1;
  const total = list.data?.meta.totalItems ?? 0;
  const canAddShift = access.availability("POST /api/v1/company/shifts").state === "enabled";
  const readsPeople = access.availability("GET /api/v1/company/users").state === "enabled";

  function show(next: Opened) {
    save.reset();
    saveMany.reset();
    setSaved(null);
    setDraft(next && next !== "many" ? draftFor(next) : emptyDraft);
    setAsked(null);
    // Closing a result ends its choice: a tick on someone gone from the list cannot be undone.
    if (result) {
      const covered = [...result.people.keys()].map((publicId) => ({ publicId }));
      setSelection((before) => choosing(before, covered, false));
    }
    setResult(null);
    if (!next && chosen)
      setReturnTo(chosen === "many" || fromBar.current ? "bar" : { person: chosen.publicId });
    setChosen(next);
  }

  function ask(next: Opened) {
    if (once.sending() || onceMany.sending() || saving) return;
    if (next && next !== "many" && person?.publicId === next.publicId) return;
    if (dirty) setAsked({ next });
    else show(next);
  }

  /** One ticked person has the fuller form of one person; several have the form for many. */
  function assignTicked() {
    const [only] = ticked;
    fromBar.current = true;
    ask(ticked.length === 1 && only ? only : "many");
  }

  function fix(refused: RefusedPerson[]) {
    const again = refused.flatMap(({ publicId }) => result?.people.get(publicId) ?? []);
    saveMany.reset();
    setResult(null);
    setSelection(choosing(noSelection, again, true));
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
        <PeopleList
          people={people}
          chosen={person?.publicId}
          onChoose={(chosenPerson) => {
            fromBar.current = false;
            ask(chosenPerson);
          }}
          ticked={selection}
          locked={locked}
          onTick={(changed, on) => setSelection((before) => choosing(before, changed, on))}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "mx-auto max-w-7xl",
        open && "lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6",
      )}
    >
      {/* Under a panel that covers the page, nothing can be reached. */}
      {/* Not `invisible`, which a transition on each element delays past the return of focus. */}
      <div className="min-w-0 space-y-5" inert={open && coversPage}>
        <header className="space-y-1">
          <h1 ref={titleRef} tabIndex={-1} className="text-2xl font-semibold tracking-tight">
            {t("title")}
          </h1>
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

        {(search.branch || search.department) && total > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              intent="action"
              size="sm"
              isLoading={everyone.isPending}
              // Until the new filters have answered, the total is of the old ones.
              disabled={list.isPlaceholderData || locked}
              onClick={() => {
                if (total > bulkLimit) setOverLimit(true);
                else everyone.mutate(search);
              }}
            >
              {t("many.chooseAll", { total: total.toLocaleString("en-US") })}
            </Button>
            {(overLimit || everyone.isError) && (
              <p role="alert" className="text-xs">
                {t(overLimit ? "many.limit" : "list.failed")}
              </p>
            )}
          </div>
        )}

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

        {ticked.length > 0 && !many && (
          <SelectionBar
            count={ticked.length}
            onClear={() => {
              setSelection(noSelection);
              titleRef.current?.focus({ preventScroll: true });
            }}
            onAssign={assignTicked}
            assignRef={barRef}
          />
        )}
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

      {many && !result && (
        <AssignManyPanel
          people={ticked}
          companyToday={today}
          draft={draft}
          onChange={setDraft}
          onLeaveOut={(out) => setSelection((before) => choosing(before, [out], false))}
          onSave={onceMany.send}
          onClose={() => ask(null)}
          saving={saving}
          failed={
            saveMany.isError ? { body: saveMany.variables.body, error: saveMany.error } : null
          }
        />
      )}
      {many && result && <BulkResultPanel result={result} onFix={fix} onClose={() => ask(null)} />}

      <ConfirmDialog
        open={asked !== null}
        tone="consequential"
        title={t("discard.title")}
        description={
          many ? t("discard.many") : t("discard.description", { name: person?.name ?? "" })
        }
        confirmLabel={t("discard.confirm")}
        cancelLabel={t("discard.stay")}
        onClose={() => setAsked(null)}
        onConfirm={() => show(asked?.next ?? null)}
      />
      <LeavePageGuard unsaved={dirty || saving} saving={saving} />
    </div>
  );
}

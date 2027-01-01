import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useEffectEvent } from "react";
import { useTranslation } from "react-i18next";

import { companyShiftsQuery, useCompanyToday } from "@/features/company-shifts";
import { isCompanyBlocked, OperationRefusal, useCompanyAccess } from "@/shared/api";
import { cn } from "@/shared/lib/cn";
import { CompanyAccessNotice } from "@/shared/ui/company-access-notice";

import { namedPersonQuery, peopleSchedulesQuery } from "../api/people-schedules";
import { peopleQuery, type ShiftAssignmentsSearch } from "../model/page-search";
import { AssignmentPanels } from "./assignment-panels";
import { Board } from "./board";
import { ChooseEveryone, useChooseEveryone } from "./choose-everyone";
import { ListPages, useLastPageWithPeople } from "./list-pages";
import { NoShiftsNotice } from "./no-shifts-notice";
import { PeopleFilters } from "./people-filters";
import { PeopleSection } from "./people-section";
import { SavedMessage } from "./saved-message";
import { SelectionBar } from "./selection-bar";
import { useAssignment } from "./use-assignment";
import { useCoversPage, usePhone } from "./use-covers-page";
import { useReturnFocus } from "./use-return-focus";
import { useSelection } from "./use-selection";
import { ViewSwitch } from "./view-switch";

export function ShiftAssignmentsPage({ search }: { search: ShiftAssignmentsSearch }) {
  const { t } = useTranslation("shift-assignments");
  const access = useCompanyAccess();
  const navigate = useNavigate();
  const identity = access.user?.publicId ?? "";
  const { today } = useCompanyToday(access.user?.companyTimeZone);
  const phone = usePhone();
  const board = search.view === "board";
  // A phone has room to read two weeks.
  const shown = board && phone ? { ...search, weeks: 2 as const } : search;
  const list = useQuery({
    ...peopleSchedulesQuery(identity, shown, today),
    enabled: Boolean(identity),
  });
  // While other dates are being read, the people still shown say nothing about them.
  const { from, to } = peopleQuery(shown, today);
  const read =
    !list.isPlaceholderData || Boolean(list.data && list.data.from <= from && list.data.to >= to);
  const readsShifts = access.availability("GET /api/v1/company/shifts").state === "enabled";
  const shifts = useQuery({ ...companyShiftsQuery(identity), enabled: readsShifts });

  const selection = useSelection();
  const focus = useReturnFocus();
  const assignment = useAssignment({
    selection,
    listed: list.data?.items ?? [],
    companyToday: today,
    onClosed: focus.returnTo,
  });
  const everyone = useChooseEveryone(search, today, (people) => selection.tick(people, true));
  const coversPage = useCoversPage();

  function change(patch: Partial<ShiftAssignmentsSearch>, replace = false) {
    everyone.reset();
    void navigate({
      to: "/company/shift-assignments",
      search: { ...search, page: undefined, ...patch },
      replace,
    });
  }

  const { data: named } = useQuery({
    ...namedPersonQuery(identity, search.history ?? "", search.q, today),
    enabled: Boolean(identity && search.history),
  });
  const openNamed = useEffectEvent((person: NonNullable<typeof named>) => {
    assignment.open(person);
    assignment.showHistory(true);
    void navigate({
      to: "/company/shift-assignments",
      search: { ...search, history: undefined },
      replace: true,
    });
  });
  useEffect(() => {
    if (named) openNamed(named);
  }, [named]);

  const emptied = list.data && !list.isPlaceholderData && list.data.items.length === 0;
  const lastPage = list.data?.meta.totalPages ?? 0;
  useLastPageWithPeople(search, emptied, lastPage);

  if (isCompanyBlocked(list.error)) throw list.error;
  if (list.error instanceof OperationRefusal && [403, 404].includes(list.error.status))
    throw list.error;
  if (!access.user) return null;

  const { isOpen, ticked, locked, saved, many, person } = assignment;
  const total = list.data?.meta.totalItems ?? 0;

  return (
    <div
      className={cn(
        "mx-auto max-w-7xl",
        isOpen && "lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6",
      )}
    >
      {/* Under a panel that covers the page, nothing can be reached. */}
      {/* Not `invisible`, which a transition on each element delays past the return of focus. */}
      <div className="min-w-0 space-y-5" inert={isOpen && coversPage}>
        <header className="space-y-1">
          <h1 ref={focus.titleRef} tabIndex={-1} className="text-2xl font-semibold tracking-tight">
            {t("title")}
          </h1>
          <p className="max-w-2xl text-sm text-[var(--color-text-muted)]">{t("intro")}</p>
        </header>

        {access.policy && <CompanyAccessNotice {...access.policy} />}

        {shifts.data?.items.length === 0 && <NoShiftsNotice />}

        <ViewSwitch board={board} onChange={(view) => change({ view })} />

        <PeopleFilters
          search={search}
          counts={list.data?.counts}
          total={list.data?.meta.totalItems}
          onChange={change}
        />

        {(search.branch || search.department) && total > 0 && (
          <ChooseEveryone
            everyone={everyone}
            total={total}
            // Until the new filters have answered, the total is of the old ones.
            disabled={list.isPlaceholderData || locked}
          />
        )}

        <PeopleSection
          search={search}
          list={list}
          chosen={person?.publicId}
          onChoose={assignment.open}
          ticked={selection.selected}
          locked={locked}
          onTick={selection.tick}
          drawn={
            board
              ? (people) => (
                  <Board
                    people={people}
                    read={read}
                    shifts={shifts.data?.items ?? []}
                    search={shown}
                    today={today}
                    phone={phone}
                    assignment={assignment}
                    ticked={selection.selected}
                    onTick={selection.tick}
                    onChange={(patch) => change({ page: search.page, ...patch })}
                  />
                )
              : undefined
          }
        />

        {lastPage > 1 && (
          <ListPages
            page={search.page ?? 1}
            lastPage={lastPage}
            onPage={(page) => change({ page })}
          />
        )}

        {saved && <SavedMessage saved={saved} ref={focus.savedRef} />}

        {ticked.length > 0 && !many && (
          <SelectionBar
            count={ticked.length}
            onClear={() => {
              selection.clear();
              focus.titleRef.current?.focus({ preventScroll: true });
            }}
            onAssign={assignment.openTicked}
            assignRef={focus.barRef}
          />
        )}
      </div>

      <AssignmentPanels assignment={assignment} />
    </div>
  );
}

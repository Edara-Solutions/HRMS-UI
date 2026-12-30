import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { companyShiftsQuery, useCompanyToday } from "@/features/company-shifts";
import { isCompanyBlocked, OperationRefusal, useCompanyAccess } from "@/shared/api";
import { cn } from "@/shared/lib/cn";
import { CompanyAccessNotice } from "@/shared/ui/company-access-notice";

import { peopleSchedulesQuery } from "../api/people-schedules";
import type { ShiftAssignmentsSearch } from "../model/page-search";
import { AssignmentPanels } from "./assignment-panels";
import { ChooseEveryone, useChooseEveryone } from "./choose-everyone";
import { ListPages, useLastPageWithPeople } from "./list-pages";
import { NoShiftsNotice } from "./no-shifts-notice";
import { PeopleFilters } from "./people-filters";
import { PeopleSection } from "./people-section";
import { SavedMessage } from "./saved-message";
import { SelectionBar } from "./selection-bar";
import { useAssignment } from "./use-assignment";
import { useCoversPage } from "./use-covers-page";
import { useReturnFocus } from "./use-return-focus";
import { useSelection } from "./use-selection";

export function ShiftAssignmentsPage({ search }: { search: ShiftAssignmentsSearch }) {
  const { t } = useTranslation("shift-assignments");
  const access = useCompanyAccess();
  const navigate = useNavigate();
  const identity = access.user?.publicId ?? "";
  const { today } = useCompanyToday(access.user?.companyTimeZone);
  const list = useQuery({
    ...peopleSchedulesQuery(identity, search, today),
    enabled: Boolean(identity),
  });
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

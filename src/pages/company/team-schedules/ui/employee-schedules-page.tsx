import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CalendarX2, SearchX, Users } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useCompanyToday } from "@/features/company-shifts";
import { isCompanyBlocked, OperationRefusal, useCompanyAccess } from "@/shared/api";
import { defaultTablePageSize, usePreferencesStore } from "@/shared/config";
import { Button } from "@/shared/ui/button";
import { CompanyAccessNotice } from "@/shared/ui/company-access-notice";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { EmptyState } from "@/shared/ui/empty-state";
import { LeaveGuard } from "@/shared/ui/leave-guard";
import { PageHeader } from "@/shared/ui/page-header";
import { useCoversPage } from "@/shared/ui/side-panel";
import { Skeleton } from "@/shared/ui/skeleton";
import { TablePagination } from "@/shared/ui/table-pagination";
import {
  addDays,
  dayKey,
  DayList,
  DayPanel,
  type ScheduleDay,
  type SchedulePerson,
  useDayWords,
  useRefreshOnNotice,
  WeekNav,
  weekOf,
  weekShown,
  WeekTable,
} from "@/widgets/schedule-day";

import { schedulesQuery, schedulesRoot } from "../api/schedules";
import type { EmployeeSchedulesSearch } from "../model/employee-search";
import { isFiltered, noFilters, ScheduleFilters } from "./schedule-filters";

interface PageProps {
  search: EmployeeSchedulesSearch;
  onSearch: (next: EmployeeSchedulesSearch) => void;
}

interface Chosen {
  person: SchedulePerson;
  day: ScheduleDay;
}

/** The floating form's width, in pixels. */
const PANEL = 352;

const buttonsOf = (key: string) => [
  ...document.querySelectorAll<HTMLElement>(`[data-day="${CSS.escape(key)}"]`),
];
/** The table's button or the narrow list's, whichever is on screen. */
const shownButton = (key: string) =>
  buttonsOf(key).find((button) => button.offsetParent) ?? buttonsOf(key)[0];

/** Under the day's button and in line with it, kept inside the page. */
function beside(key: string, page: HTMLElement | null, rtl: boolean) {
  const button = shownButton(key);
  if (!button || !page) return { top: 0, above: 0, start: 0 };
  const day = button.getBoundingClientRect();
  const box = page.getBoundingClientRect();
  const start = rtl ? box.right - day.right : day.left - box.left;
  return {
    top: day.bottom - box.top + 6,
    above: day.top - box.top - 6,
    start: Math.max(0, Math.min(start, box.width - PANEL)),
  };
}

const counted = [
  ["no-schedule", "noSchedule", "all.countNoSchedule"],
  ["ends-soon", "endsSoon", "all.countEndsSoon"],
] as const;

export function EmployeeSchedulesPage({ search, onSearch }: PageProps) {
  const { t } = useTranslation("schedule");
  const words = useDayWords();
  const access = useCompanyAccess();
  const identity = access.user?.publicId ?? "";
  const queryClient = useQueryClient();
  const { today } = useCompanyToday(access.user?.companyTimeZone);
  const { from, picked } = weekShown(search, today);
  const page = search.page ?? 1;
  const pageSize = search.pageSize ?? defaultTablePageSize;

  const list = useQuery({
    ...schedulesQuery(identity, {
      from,
      to: addDays(from, 6),
      page,
      pageSize,
      search: search.q || undefined,
      branchPublicId: search.branch,
      departmentPublicId: search.department,
      only: search.only,
    }),
    enabled: Boolean(identity),
  });
  const { data, error, isFetching, refetch } = list;
  useRefreshOnNotice(useCallback(() => void refetch(), [refetch]));
  const read = useCallback(
    () => queryClient.invalidateQueries({ queryKey: schedulesRoot(identity) }),
    [queryClient, identity],
  );

  const state = (operation: Parameters<typeof access.availability>[0]) =>
    access.availability(operation).state;
  const rights = {
    change: state("POST /api/v1/company/users/{publicId}/day-changes") === "enabled",
    correct: state("POST /api/v1/company/users/{publicId}/day-changes/corrections") === "enabled",
  };
  const assigns = state("GET /api/v1/company/shift-assignments/people") === "enabled";

  const [chosen, setChosen] = useState<Chosen | null>(null);
  /** The day asked for while something typed would be lost; `null` to close. */
  const [asked, setAsked] = useState<{ next: Chosen | null } | null>(null);
  const [done, setDone] = useState<string>();
  const [form, setForm] = useState({ typed: false, saving: false });
  const returnTo = useRef<string | null>(null);
  const covers = useCoversPage();
  const rtl = usePreferencesStore((state) => state.locale === "ar");
  const root = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ top: 0, above: 0, start: 0 });

  function show(next: Chosen | null) {
    if (!next && chosen) returnTo.current = dayKey(chosen.person.publicId, chosen.day.date);
    setAsked(null);
    setForm({ typed: false, saving: false });
    if (next) setAt(beside(dayKey(next.person.publicId, next.day.date), root.current, rtl));
    setChosen(next);
  }
  function ask(next: Chosen | null) {
    if (form.saving) return;
    if (form.typed) setAsked({ next });
    else show(next);
  }

  // Back to the day the form was opened from, as the table or the list shows it.
  useEffect(() => {
    const key = returnTo.current;
    if (chosen || !key) return;
    returnTo.current = null;
    shownButton(key)?.focus();
  }, [chosen]);

  if (isCompanyBlocked(error)) throw error;
  if (error instanceof OperationRefusal && [403, 404].includes(error.status)) throw error;
  if (!access.user) return null;

  const person =
    chosen &&
    (data?.items.find((item) => item.publicId === chosen.person.publicId) ?? chosen.person);
  const day = chosen && (person?.days.find((each) => each.date === chosen.day.date) ?? chosen.day);

  function change(patch: Partial<EmployeeSchedulesSearch>) {
    setDone(undefined);
    onSearch({ ...search, page: undefined, ...patch });
  }
  const move = (step: 1 | -1) => change({ from: addDays(from, step * 7), day: undefined });

  const dates = data ? weekOf(data.from) : [];
  const choices = {
    branches: true,
    open: chosen && { publicId: chosen.person.publicId, date: chosen.day.date },
    onDay: rights.change
      ? (someone: SchedulePerson, each: ScheduleDay) => {
          setDone(undefined);
          if (chosen?.person.publicId === someone.publicId && chosen.day.date === each.date) return;
          ask({ person: someone, day: each });
        }
      : undefined,
  };

  function body() {
    if (error && !data)
      return (
        <EmptyState
          icon={CalendarX2}
          title={t("failed")}
          action={
            <Button variant="secondary" size="sm" onClick={() => void refetch()}>
              {t("retry")}
            </Button>
          }
        />
      );
    if (!data)
      return (
        <output aria-label={t("loading")} className="block space-y-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-64 w-full" />
        </output>
      );
    if (data.meta.totalItems === 0)
      return isFiltered(search) ? (
        <EmptyState
          icon={SearchX}
          title={t("all.noMatch")}
          action={
            <Button variant="secondary" size="sm" onClick={() => change(noFilters)}>
              {t("all.clear")}
            </Button>
          }
        />
      ) : (
        <EmptyState icon={Users} title={t("all.empty")} description={t("all.emptyBody")} />
      );
    return (
      <>
        <WeekTable
          {...choices}
          people={data.items}
          dates={dates}
          today={today}
          marked={search.day}
        />
        <DayList
          {...choices}
          title={t("all.title")}
          people={data.items}
          dates={dates}
          today={today}
          picked={dates.includes(picked) ? picked : data.from}
          onPick={(date) => onSearch({ ...search, day: date })}
        />
        {data.meta.totalItems > pageSize && (
          <TablePagination
            page={data.meta.page}
            totalPages={data.meta.totalPages}
            pageSize={pageSize}
            isFetching={isFetching}
            onPageChange={(next) => onSearch({ ...search, page: next })}
            onPageSizeChange={(next) => change({ pageSize: next })}
            text={{
              count: t("team.count", { total: data.meta.totalItems }),
              page: t("team.page", { page: data.meta.page, totalPages: data.meta.totalPages }),
              pageSize: t("team.pageSize"),
              navigation: t("team.pages"),
              previous: t("team.previous"),
              next: t("team.next"),
            }}
          />
        )}
      </>
    );
  }

  return (
    <div ref={root} className="relative">
      {/* Under a panel that covers the page, nothing can be reached. */}
      <div className="min-w-0 space-y-5" inert={chosen !== null && covers}>
        <PageHeader
          title={t("all.title")}
          action={
            <WeekNav
              from={from}
              to={addDays(from, 6)}
              onPrevious={() => move(-1)}
              onNext={() => move(1)}
              onToday={
                from === today ? undefined : () => change({ from: undefined, day: undefined })
              }
            />
          }
        />
        {access.policy && <CompanyAccessNotice {...access.policy} />}
        <ScheduleFilters search={search} onChange={change}>
          {data && (
            <ul className="ms-auto flex flex-wrap justify-end gap-x-4 gap-y-1 text-[13px] text-[var(--color-text-muted)]">
              {counted.map(([only, key, text]) => (
                <li key={only}>
                  {assigns && data.counts[key] > 0 ? (
                    <Link
                      to="/company/shift-assignments"
                      search={{
                        only,
                        q: search.q,
                        branch: search.branch,
                        department: search.department,
                      }}
                      className="underline-offset-4 hover:underline"
                    >
                      {t(text, { count: data.counts[key] })}
                    </Link>
                  ) : (
                    t(text, { count: data.counts[key] })
                  )}
                </li>
              ))}
            </ul>
          )}
        </ScheduleFilters>
        <output className="block text-sm empty:sr-only">{done}</output>
        {body()}
      </div>
      {chosen && person && day && (
        <DayPanel
          key={dayKey(person.publicId, day.date)}
          person={person}
          day={day}
          at={at}
          rights={rights}
          correction={
            <Link
              to="/company/shift-assignments"
              search={{ q: person.employeeCode ?? person.name, history: person.publicId }}
              className="font-medium text-[var(--color-primary)] underline underline-offset-4"
            >
              {t("change.correct", { name: person.name })}
            </Link>
          }
          refresh={read}
          onDone={(what) => {
            setDone(t(`change.${what}`, { name: person.name, date: words.fullDate(day.date) }));
            show(null);
          }}
          onClose={() => ask(null)}
          onState={setForm}
        />
      )}
      <ConfirmDialog
        open={asked !== null}
        tone="consequential"
        title={t("change.discard.title")}
        description={t("change.discard.body")}
        confirmLabel={t("change.discard.confirm")}
        cancelLabel={t("change.discard.stay")}
        onClose={() => setAsked(null)}
        onConfirm={() => show(asked?.next ?? null)}
      />
      <LeaveGuard
        sameScreenPasses
        unsaved={() => form.typed || form.saving}
        saving={form.saving}
        words={{
          title: t("change.discard.title"),
          description: t("change.discard.body"),
          confirm: t("change.discard.confirm"),
          stay: t("change.discard.stay"),
          savingTitle: t("change.leaveSaving.title"),
          savingDescription: t("change.leaveSaving.body"),
          savingStay: t("change.discard.stay"),
        }}
      />
    </div>
  );
}

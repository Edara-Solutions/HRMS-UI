import { useQuery } from "@tanstack/react-query";
import { CalendarX2 } from "lucide-react";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import { useCompanyToday } from "@/features/company-shifts";
import { useCompanySession } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";
import {
  addDays,
  firstHoliday,
  hoursFit,
  isRunning,
  myScheduleQuery,
  useMinuteClock,
  useRefreshOnNotice,
  WeekNav,
} from "@/widgets/schedule-day";

import type { MyScheduleSearch } from "../model/search";
import { ComingUp } from "./coming-up";
import { DayHero } from "./day-hero";
import { SpecialDays } from "./special-days";
import { useDesk, useWide } from "./use-wide";
import { WeekCalendar } from "./week-calendar";

/** The furthest one read reaches, and how far it looks ahead when it starts at yesterday. */
const REACH = 34;
const AHEAD = REACH - 1;

interface MySchedulePageProps {
  search: MyScheduleSearch;
  onSearch: (next: MyScheduleSearch) => void;
}

export function MySchedulePage({ search, onSearch }: MySchedulePageProps) {
  const { t } = useTranslation("schedule");
  const userPublicId = useCompanySession((state) => state.session?.user.publicId ?? "");
  const displayZone = useCompanySession((state) => state.session?.user.displayTimeZone);
  // The answer names the reader's own timezone, which decides what "today" is.
  const [zone, setZone] = useState(displayZone);
  const { today } = useCompanyToday(zone);
  const now = useMinuteClock();
  const wide = useWide();
  const desk = useDesk();
  const twelve = usePreferencesStore((state) => state.clock === "12h");
  const yesterday = addDays(today, -1);

  const { data: ahead, refetch: refetchAhead } = useQuery(
    // From yesterday, whose night may still be running.
    myScheduleQuery(userPublicId, yesterday, addDays(today, AHEAD)),
  );
  if (ahead && ahead.timeZone !== zone) setZone(ahead.timeZone);

  const year = search.day ? undefined : search.holidaysOf;
  const newYear = `${year}-01-01`;
  const yearFrom = year !== undefined && newYear > today ? newYear : today;
  const { data: yearAhead, isLoading: seeking } = useQuery({
    ...myScheduleQuery(userPublicId, yearFrom, addDays(yearFrom, REACH)),
    enabled: year !== undefined,
    placeholderData: undefined,
  });
  const holidayDate =
    year === undefined
      ? undefined
      : firstHoliday(yearAhead?.days.filter((day) => day.date.startsWith(`${year}-`)) ?? [])?.date;

  const wanted = search.day ?? holidayDate;
  const from =
    search.from ?? (wanted && (wanted < today || wanted > addDays(today, 6)) ? wanted : today);
  const to = addDays(from, 6);
  const within = (date: string) => date >= from && date <= to;
  const picked = wanted && within(wanted) ? wanted : within(today) ? today : from;

  const {
    data: week,
    isError,
    isPlaceholderData,
    refetch: refetchWeek,
  } = useQuery(myScheduleQuery(userPublicId, from, to));
  useRefreshOnNotice(
    useCallback(() => {
      void refetchWeek();
      void refetchAhead();
    }, [refetchWeek, refetchAhead]),
  );

  const running = ahead?.days.find(
    (candidate) => candidate.date === yesterday && isRunning(candidate, now),
  );
  // On top until a day is chosen.
  const lastNight = !wanted && within(today) ? running : undefined;
  // Today stays offered while a chosen day hides a night still running.
  const atRest = from === today && picked === today && !(running && wanted);

  const coming = (
    <ComingUp
      key="coming"
      days={ahead?.days ?? []}
      today={today}
      shown={{ from, to }}
      onOpen={(date) => onSearch({ day: date })}
    />
  );

  const move = (step: 1 | -1) => onSearch({ from: addDays(from, step * 7) });
  const days = week?.days;
  // The week on screen stays while the next one is read, so a swipe never empties the page.
  const day =
    days?.find((candidate) => candidate.date === picked) ??
    (isPlaceholderData ? days?.[0] : undefined);

  return (
    <div className="space-y-6">
      <PageHeader title={t("mine.title")} />
      {isError && !days ? (
        <EmptyState
          icon={CalendarX2}
          title={t("failed")}
          action={
            <Button variant="secondary" size="sm" onClick={() => void refetchWeek()}>
              {t("retry")}
            </Button>
          }
        />
      ) : !days || !day || seeking ? (
        <output aria-label={t("loading")} className="block space-y-4">
          <Skeleton className="h-36 w-full max-w-md" />
          <Skeleton className="h-96 w-full" />
        </output>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <DayHero day={lastNight ?? day} today={today} now={now} />
          {/* Beside the chosen day on a computer, after the calendar below that, as read aloud. */}
          {wide && coming}
          <div className="min-w-0 space-y-3 lg:col-span-2">
            <WeekNav
              from={from}
              to={to}
              onPrevious={() => move(-1)}
              onNext={() => move(1)}
              onToday={atRest ? undefined : () => onSearch({})}
            />
            <WeekCalendar
              days={days}
              homeBranch={week.branch?.publicId ?? null}
              today={today}
              picked={lastNight?.date ?? picked}
              now={now}
              onPick={(date) => onSearch({ from, day: date })}
              onWeek={move}
              below={(crowded) => (
                <SpecialDays
                  days={days}
                  today={today}
                  homeBranch={week.branch?.publicId ?? null}
                  always={crowded || !hoursFit(days, { desk, wide, twelve })}
                />
              )}
            />
          </div>
          {!wide && coming}
        </div>
      )}
    </div>
  );
}

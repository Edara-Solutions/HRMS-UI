import { useQuery } from "@tanstack/react-query";
import { CalendarX2, Users } from "lucide-react";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import { useCompanyToday } from "@/features/company-shifts";
import { OperationRefusal } from "@/shared/api";
import { useCompanySession } from "@/shared/auth";
import { defaultTablePageSize } from "@/shared/config";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";
import { TablePagination } from "@/shared/ui/table-pagination";
import {
  addDays,
  teamScheduleQuery,
  useRefreshOnNotice,
  WeekNav,
  weekOf,
} from "@/widgets/schedule-day";

import type { TeamScheduleSearch } from "../model/search";
import { TeamDay } from "./team-day";
import { TeamTable } from "./team-table";

interface TeamSchedulePageProps {
  search: TeamScheduleSearch;
  onSearch: (next: TeamScheduleSearch) => void;
}

export function TeamSchedulePage({ search, onSearch }: TeamSchedulePageProps) {
  const { t } = useTranslation("schedule");
  const userPublicId = useCompanySession((state) => state.session?.user.publicId ?? "");
  const displayZone = useCompanySession((state) => state.session?.user.displayTimeZone);
  const [zone] = useState(displayZone);
  const { today } = useCompanyToday(zone);

  const wanted = search.day;
  const from =
    search.from ?? (wanted && (wanted < today || wanted > addDays(today, 6)) ? wanted : today);
  const dates = weekOf(from);
  const picked = wanted && dates.includes(wanted) ? wanted : dates.includes(today) ? today : from;
  const page = search.page ?? 1;
  const pageSize = search.pageSize ?? defaultTablePageSize;

  const { data, error, isFetching, refetch } = useQuery(
    teamScheduleQuery(userPublicId, { from, to: addDays(from, 6), page, pageSize }),
  );
  useRefreshOnNotice(useCallback(() => void refetch(), [refetch]));

  // Nobody reporting and a Company that is not open yet both leave nothing to show.
  const refused = error instanceof OperationRefusal && error.status === 403;
  const move = (step: 1 | -1) =>
    onSearch({ from: addDays(from, step * 7), page: search.page, pageSize: search.pageSize });

  const empty = refused || data?.meta.totalItems === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("team.title")}
        description={t("team.description")}
        action={
          empty ? undefined : (
            <WeekNav
              from={from}
              to={addDays(from, 6)}
              onPrevious={() => move(-1)}
              onNext={() => move(1)}
              onToday={
                from === today
                  ? undefined
                  : () => onSearch({ page: search.page, pageSize: search.pageSize })
              }
            />
          )
        }
      />
      {empty ? (
        <EmptyState icon={Users} title={t("team.empty")} description={t("team.emptyBody")} />
      ) : error && !data ? (
        <EmptyState
          icon={CalendarX2}
          title={t("failed")}
          action={
            <Button variant="secondary" size="sm" onClick={() => void refetch()}>
              {t("retry")}
            </Button>
          }
        />
      ) : !data ? (
        <output aria-label={t("loading")} className="block space-y-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-64 w-full" />
        </output>
      ) : (
        <>
          <TeamTable
            people={data.items}
            dates={weekOf(data.from)}
            today={today}
            marked={search.day}
          />
          <TeamDay
            people={data.items}
            dates={weekOf(data.from)}
            today={today}
            picked={weekOf(data.from).includes(picked) ? picked : data.from}
            onPick={(day) => onSearch({ ...search, day })}
          />
          {data.meta.totalItems > pageSize && (
            <TablePagination
              page={data.meta.page}
              totalPages={data.meta.totalPages}
              pageSize={pageSize}
              isFetching={isFetching}
              onPageChange={(next) => onSearch({ ...search, page: next })}
              onPageSizeChange={(next) => onSearch({ from: search.from, pageSize: next })}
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
      )}
    </div>
  );
}

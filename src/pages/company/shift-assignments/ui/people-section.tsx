import type { UseQueryResult } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Users } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import {
  type companyPeopleOperations as operations,
  ContractViolation,
  type OperationResult,
  useCompanyAccess,
} from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { Skeleton } from "@/shared/ui/skeleton";

import type { ScheduledPerson } from "../model/assignment";
import { isFiltered, type ShiftAssignmentsSearch } from "../model/page-search";
import { PeopleList } from "./people-list";

interface PeopleSectionProps extends Omit<ComponentProps<typeof PeopleList>, "people"> {
  search: ShiftAssignmentsSearch;
  list: UseQueryResult<OperationResult<typeof operations.peopleSchedules>>;
  /** Draws the people another way than as a list. */
  drawn?: (people: ScheduledPerson[]) => ReactNode;
}

/** The people, or why there are none to show. */
export function PeopleSection({ search, list, drawn, ...people }: PeopleSectionProps) {
  const { t } = useTranslation("shift-assignments");
  const navigate = useNavigate();
  const access = useCompanyAccess();
  const readsPeople = access.availability("GET /api/v1/company/users").state === "enabled";

  function content() {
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
    if (list.data.items.length === 0)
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
        {drawn ? drawn(list.data.items) : <PeopleList {...people} people={list.data.items} />}
      </div>
    );
  }

  return (
    <Card
      as="section"
      aria-label={t("list.title")}
      aria-busy={list.isFetching}
      className="min-w-0 overflow-hidden"
    >
      {content()}
    </Card>
  );
}

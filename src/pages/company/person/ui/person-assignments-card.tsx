import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { ContractViolation, useCompanyAccess } from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Skeleton } from "@/shared/ui/skeleton";
import { AssignmentHistoryList } from "@/widgets/assignment-history";

import { personQueries } from "../api/person";
import type { PersonRecord } from "../model/person";

interface PersonAssignmentsCardProps {
  person: PersonRecord;
}

/** The person's Organization Assignments, newest first: what they held and when, read-only. */
export function PersonAssignmentsCard({ person }: PersonAssignmentsCardProps) {
  const { t } = useTranslation("people");
  const access = useCompanyAccess();
  const { data, error, isPending, isError, refetch } = useQuery(
    personQueries(access.user?.publicId ?? "", person.publicId).assignments,
  );

  return (
    <Card as="section" aria-labelledby="person-assignments">
      <CardHeader>
        <CardTitle id="person-assignments">{t("assignments.title")}</CardTitle>
      </CardHeader>
      <CardContent className="p-[18px]">
        {isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : isError ? (
          <div className="space-y-2 text-sm">
            <p>
              {error instanceof ContractViolation
                ? t("state.contractUnavailable")
                : t("state.loadFailed")}
            </p>
            {!(error instanceof ContractViolation) && (
              <Button intent="action" size="sm" onClick={() => void refetch()}>
                {t("state.retry")}
              </Button>
            )}
          </div>
        ) : (
          <AssignmentHistoryList
            entries={data.items}
            companyTimeZone={access.user?.companyTimeZone ?? "UTC"}
          />
        )}
      </CardContent>
    </Card>
  );
}

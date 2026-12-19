import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { ContractViolation, useCompanyAccess } from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Skeleton } from "@/shared/ui/skeleton";
import { EmploymentHistoryList } from "@/widgets/employment-history";

import { personQueries } from "../api/person";
import type { PersonRecord } from "../model/person";

interface PersonEmploymentCardProps {
  person: PersonRecord;
}

/** The person's Employment Periods, read-only: each stint with its leaving reason and note. */
export function PersonEmploymentCard({ person }: PersonEmploymentCardProps) {
  const { t } = useTranslation("people");
  const access = useCompanyAccess();
  const { data, error, isPending, isError, refetch } = useQuery(
    personQueries(access.user?.publicId ?? "", person.publicId).employmentPeriods,
  );

  return (
    <Card as="section" aria-labelledby="person-employment">
      <CardHeader>
        <CardTitle id="person-employment">{t("employment.title")}</CardTitle>
      </CardHeader>
      <CardContent className="p-[18px]">
        {isPending ? (
          <Skeleton className="h-16 w-full" />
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
          <EmploymentHistoryList stints={data.items} />
        )}
      </CardContent>
    </Card>
  );
}

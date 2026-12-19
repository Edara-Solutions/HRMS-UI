import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Skeleton } from "@/shared/ui/skeleton";
import { EmploymentHistoryList } from "@/widgets/employment-history";

import type { SelfIdentity, SelfService } from "../api/self-service";

interface OwnEmploymentHistoryProps {
  identity: SelfIdentity;
  service: SelfService;
}

/** A Company employee's own stints, read-only. Platform accounts have no employment history. */
export function OwnEmploymentHistory({ identity, service }: OwnEmploymentHistoryProps) {
  const readHistory = service.readEmploymentHistory;
  return readHistory ? (
    <EmploymentHistoryCard identity={identity} readHistory={readHistory} />
  ) : null;
}

interface EmploymentHistoryCardProps {
  identity: SelfIdentity;
  readHistory: NonNullable<SelfService["readEmploymentHistory"]>;
}

function EmploymentHistoryCard({ identity, readHistory }: EmploymentHistoryCardProps) {
  const { t } = useTranslation("people");
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: [identity.audience, identity.publicId, "self-employment-history"],
    queryFn: ({ signal }) => readHistory(signal),
    retry: false,
  });

  return (
    <Card as="section" aria-labelledby="own-employment">
      <CardHeader>
        <CardTitle id="own-employment">{t("employment.title")}</CardTitle>
      </CardHeader>
      <CardContent className="p-[18px]">
        {isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : isError ? (
          <div className="space-y-2 text-sm">
            <p>{t("state.loadFailed")}</p>
            <Button intent="action" size="sm" onClick={() => void refetch()}>
              {t("state.retry")}
            </Button>
          </div>
        ) : (
          <EmploymentHistoryList stints={data.items} />
        )}
      </CardContent>
    </Card>
  );
}

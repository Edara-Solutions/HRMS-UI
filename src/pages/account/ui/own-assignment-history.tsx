import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { useCompanySession } from "@/shared/auth";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Skeleton } from "@/shared/ui/skeleton";
import { AssignmentHistoryList } from "@/widgets/assignment-history";

import type { SelfIdentity, SelfService } from "../api/self-service";

interface OwnAssignmentHistoryProps {
  identity: SelfIdentity;
  service: SelfService;
}

/**
 * A Company employee's own Organization Assignments, read-only, with their Manager and HR by name.
 * Platform accounts hold no assignment.
 */
export function OwnAssignmentHistory({ identity, service }: OwnAssignmentHistoryProps) {
  const readHistory = service.readAssignmentHistory;
  return readHistory ? (
    <AssignmentHistoryCard identity={identity} readHistory={readHistory} />
  ) : null;
}

interface AssignmentHistoryCardProps {
  identity: SelfIdentity;
  readHistory: NonNullable<SelfService["readAssignmentHistory"]>;
}

function AssignmentHistoryCard({ identity, readHistory }: AssignmentHistoryCardProps) {
  const { t } = useTranslation("people");
  const companyTimeZone = useCompanySession((state) => state.session?.user.companyTimeZone);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: [identity.audience, identity.publicId, "self-assignment-history"],
    queryFn: ({ signal }) => readHistory(signal),
    retry: false,
  });

  return (
    <Card as="section" aria-labelledby="own-assignments">
      <CardHeader>
        <CardTitle id="own-assignments">{t("assignments.title")}</CardTitle>
      </CardHeader>
      <CardContent className="p-[18px]">
        {isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : isError ? (
          <div className="space-y-2 text-sm">
            <p>{t("state.loadFailed")}</p>
            <Button intent="action" size="sm" onClick={() => void refetch()}>
              {t("state.retry")}
            </Button>
          </div>
        ) : (
          <AssignmentHistoryList entries={data.items} companyTimeZone={companyTimeZone ?? "UTC"} />
        )}
      </CardContent>
    </Card>
  );
}

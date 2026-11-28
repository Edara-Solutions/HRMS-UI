import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Building2 } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ContractViolation,
  OperationRefusal,
  platformCompanyOperations as operations,
  platformQueryKey,
  requestPlatformOperation,
  usePlatformAccess,
  usePlatformMutationRecovery,
} from "@/shared/api";
import { defaultTablePageSize } from "@/shared/config";
import { Button } from "@/shared/ui/button";
import { Card, CardContent } from "@/shared/ui/card";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { DataTable } from "@/shared/ui/data-table";
import { EmptyState } from "@/shared/ui/empty-state";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";
import { TablePagination } from "@/shared/ui/table-pagination";
import { registryCursorQuery } from "../api/subscriptions";
import { PlatformSubscriptionsDemo } from "./platform-subscriptions-demo";

const companyLink = (publicId: string, label: string) => (
  <Link
    to="/platform/companies/$publicId"
    params={{ publicId }}
    className="font-semibold text-[var(--color-primary)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
  >
    <bdi>{label}</bdi>
  </Link>
);
export function PlatformSubscriptionsPage() {
  const { t } = useTranslation(["platform-companies", "common"]);
  const access = usePlatformAccess();
  const recover = usePlatformMutationRecovery();
  const queryClient = useQueryClient();
  const [pagination, setPagination] = useState<{
    pageSize: number;
    cursors: (string | undefined)[];
  }>({
    pageSize: defaultTablePageSize,
    cursors: [undefined],
  });
  const { pageSize, cursors } = pagination;
  const page = cursors.length;
  const cursor = cursors.at(-1);
  const [confirming, setConfirming] = useState(false);
  const [feedback, setFeedback] = useState<string>();
  const locked = useRef(false);
  const userPublicId = access.user?.publicId ?? "";
  const { data, error, isPending, isFetching, isError, refetch } = useQuery({
    ...registryCursorQuery(userPublicId, pageSize, cursor),
    enabled: access.availability(operations.cursor.key).state === "enabled",
  });
  const expire = access.availability(operations.expireTrials.key);
  const canOpenCompany = access.availability(operations.company.key).state === "enabled";
  const reconcile = () =>
    Promise.all(
      [
        operations.cursor,
        operations.companies,
        operations.subscription,
        operations.activation,
        operations.commercial,
      ].map((operation) =>
        queryClient.invalidateQueries({ queryKey: platformQueryKey(userPublicId, operation) }),
      ),
    );
  const mutation = useMutation({
    retry: false,
    mutationFn: () => {
      if (access.availability(operations.expireTrials.key).state !== "enabled")
        throw new Error("Authority changed");
      return requestPlatformOperation(operations.expireTrials, {});
    },
    onSuccess: (result) => setFeedback(t("expiry.done", { count: result.expiredCount })),
    // Every failed run is indeterminate, even a validation or contract error: previous transactions may have committed.
    onError: async (error) => {
      await recover(error);
      setFeedback(t("expiry.indeterminate"));
    },
    onSettled: async () => {
      await Promise.all(
        [
          operations.cursor,
          operations.companies,
          operations.subscription,
          operations.activation,
          operations.commercial,
        ].map((operation) =>
          queryClient.invalidateQueries({ queryKey: platformQueryKey(userPublicId, operation) }),
        ),
      );
      locked.current = false;
      setConfirming(false);
    },
  });
  if (!access.user) return null;
  if (error instanceof OperationRefusal && [403, 404].includes(error.status)) throw error;
  const nextCursor = data?.meta.hasMore ? data.meta.nextCursor : null;
  const canAdvance = !!nextCursor && !cursors.includes(nextCursor);
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader title={t("subscriptions.title")} description={t("subscriptions.description")} />
      <PlatformSubscriptionsDemo />
      {expire.state !== "hidden" && (
        <Card as="section">
          <CardContent className="space-y-4 p-4">
            <h2 className="font-semibold">{t("expiry.title")}</h2>
            <p className="text-sm">{t("expiry.description")}</p>
            {feedback && <p role={mutation.isError ? "alert" : "status"}>{feedback}</p>}
            <Button
              intent="destructive-trigger"
              disabled={expire.state !== "enabled" || mutation.isPending || mutation.isError}
              onClick={() => setConfirming(true)}
            >
              {t("expiry.action")}
            </Button>
            {mutation.isError && (
              <Button
                intent="action"
                disabled={mutation.isPending}
                onClick={async () => {
                  await reconcile();
                  mutation.reset();
                }}
              >
                {t("reconcile")}
              </Button>
            )}
          </CardContent>
        </Card>
      )}
      {access.availability(operations.cursor.key).state !== "hidden" && (
        <section aria-labelledby="subscription-workspaces-title" className="space-y-3">
          <h2 id="subscription-workspaces-title" className="font-semibold">
            {t("subscriptions.companies")}
          </h2>
          <Card aria-busy={isFetching}>
            <CardContent className="p-0">
              {isPending ? (
                <output aria-label={t("loading")} className="block space-y-3 p-4">
                  {[0, 1, 2].map((row) => (
                    <Skeleton key={row} className="h-11 w-full" />
                  ))}
                </output>
              ) : isError ? (
                <EmptyState
                  role="alert"
                  icon={Building2}
                  title={t(error instanceof ContractViolation ? "contract" : "loadFailed")}
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      {!(error instanceof ContractViolation) && (
                        <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                          {t("retry")}
                        </Button>
                      )}
                      {page > 1 && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setPagination({ pageSize, cursors: [undefined] })}
                        >
                          {t("firstPage")}
                        </Button>
                      )}
                    </div>
                  }
                />
              ) : data.companies.length === 0 ? (
                <EmptyState icon={Building2} title={t("empty")} />
              ) : (
                <DataTable
                  items={data.companies}
                  getRowKey={(company) => company.publicId}
                  minWidth="480px"
                  columns={[
                    {
                      id: "company",
                      header: t("field.name"),
                      cell: (company) =>
                        canOpenCompany ? (
                          companyLink(company.publicId, company.name)
                        ) : (
                          <bdi>{company.name}</bdi>
                        ),
                    },
                    {
                      id: "action",
                      header: t("registry.action"),
                      cell: (company) =>
                        canOpenCompany
                          ? companyLink(company.publicId, t("subscriptions.view"))
                          : null,
                    },
                  ]}
                  renderMobileItem={(company) => (
                    <div className="flex flex-wrap items-center justify-between gap-2 p-4">
                      {canOpenCompany ? (
                        companyLink(company.publicId, company.name)
                      ) : (
                        <bdi>{company.name}</bdi>
                      )}
                      {canOpenCompany && companyLink(company.publicId, t("subscriptions.view"))}
                    </div>
                  )}
                />
              )}
            </CardContent>
            {data && !isError && (
              <TablePagination
                page={page}
                hasNextPage={canAdvance}
                pageSize={pageSize}
                isFetching={isFetching}
                onPageChange={(nextPage) => {
                  if (nextPage < page) {
                    setPagination({ pageSize, cursors: cursors.slice(0, nextPage) });
                  } else if (canAdvance && nextCursor) {
                    setPagination({ pageSize, cursors: [...cursors, nextCursor] });
                  }
                }}
                onPageSizeChange={(nextSize) =>
                  setPagination({ pageSize: nextSize, cursors: [undefined] })
                }
                text={{
                  count: t("subscriptions.pageCount", { count: data.companies.length }),
                  page: t("common:table.page", { page }),
                  pageSize: t("common:table.pageSize"),
                  navigation: t("subscriptions.pagination"),
                  previous: t("common:table.previous"),
                  next: t("common:table.next"),
                }}
              />
            )}
          </Card>
        </section>
      )}
      {confirming && (
        <ConfirmDialog
          open
          title={t("expiry.title")}
          description={t("expiry.confirm")}
          confirmLabel={t("expiry.action")}
          cancelLabel={t("cancel")}
          typedConfirmation={{ label: t("expiry.typed"), target: "EXPIRE" }}
          isLoading={mutation.isPending}
          onClose={() => {
            if (!locked.current) setConfirming(false);
          }}
          onConfirm={() => {
            if (!locked.current) {
              locked.current = true;
              mutation.mutate();
            }
          }}
        />
      )}
    </div>
  );
}

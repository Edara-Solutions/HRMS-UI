import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Building2, Plus, Search } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RegistryForm } from "@/features/platform-company-registry";
import {
  ContractViolation,
  OperationRefusal,
  platformCompanyOperations as operations,
  usePlatformAccess,
} from "@/shared/api";
import { RouteAccessRefusal } from "@/shared/auth";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent } from "@/shared/ui/card";
import { DataTable } from "@/shared/ui/data-table";
import { Dialog, DialogTitle, useDialogIds } from "@/shared/ui/dialog";
import { EmptyState } from "@/shared/ui/empty-state";
import { Input } from "@/shared/ui/input";
import { PageHeader } from "@/shared/ui/page-header";
import { Skeleton } from "@/shared/ui/skeleton";
import { TablePagination } from "@/shared/ui/table-pagination";
import { companiesQuery } from "../api/companies";
import {
  COMPANY_PAGE_SIZES,
  type CompaniesSearch,
  DEFAULT_COMPANY_PAGE_SIZE,
} from "../model/page-search";
import { RestoreCompany } from "./restore-company";

interface Props {
  search: CompaniesSearch;
}
const companyLink = (publicId: string, label: string) => (
  <Link
    to="/platform/companies/$publicId"
    params={{ publicId }}
    className="font-semibold text-[var(--color-primary)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
  >
    <bdi>{label}</bdi>
  </Link>
);
export function PlatformCompaniesPage({ search }: Props) {
  const { t, i18n } = useTranslation("platform-companies");
  const access = usePlatformAccess();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const { titleId } = useDialogIds();
  const query = search.q?.trim() || undefined;
  const debouncedQuery = useDebouncedValue(query, 250);
  const waitingForSearch = query !== debouncedQuery;
  const pageSize = search.pageSize ?? DEFAULT_COMPANY_PAGE_SIZE;
  const { data, error, isPending, isFetching, isError, refetch } = useQuery({
    ...companiesQuery(access.user?.publicId ?? "", search.page, pageSize, debouncedQuery),
    enabled: !waitingForSearch && access.availability(operations.companies.key).state === "enabled",
  });
  if (error instanceof OperationRefusal && [403, 404].includes(error.status)) throw error;
  if (!access.user) return null;
  if (access.availability(operations.companies.key).state === "hidden")
    throw new RouteAccessRefusal("platform");
  const create = access.availability(operations.create.key);
  const formatCreated = (value: string) =>
    new Intl.DateTimeFormat(i18n.language === "ar" ? "ar-SA-u-ca-gregory" : "en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(value));
  const rows = data?.data ?? [];
  const totalPages = Math.max(1, data?.meta.totalPages ?? 1);
  const changeSearch = (next: Partial<CompaniesSearch>, replace = false) =>
    void navigate({ to: "/platform/companies", search: { ...search, ...next }, replace });
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title={t("registry.title")}
        description={t("registry.description")}
        action={
          <div className="flex flex-wrap gap-2">
            <RestoreCompany />
            {create.state !== "hidden" && (
              <Button
                intent="cta"
                leadingIcon={<Plus size={15} aria-hidden="true" />}
                disabled={create.state !== "enabled" || isError}
                onClick={() => setCreating(true)}
              >
                {t("create")}
              </Button>
            )}
          </div>
        }
      />
      <div className="relative max-w-md">
        <Search
          aria-hidden="true"
          size={15}
          className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]"
        />
        <Input
          type="search"
          aria-label={t("search")}
          placeholder={t("search")}
          maxLength={100}
          className="ps-9"
          value={search.q ?? ""}
          onChange={(event) => changeSearch({ q: event.target.value || undefined, page: 1 }, true)}
        />
      </div>
      <Card aria-busy={waitingForSearch || isFetching}>
        <CardContent className="p-0">
          {waitingForSearch || isPending ? (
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
                !(error instanceof ContractViolation) && (
                  <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                    {t("retry")}
                  </Button>
                )
              }
            />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={Building2}
              title={t(
                search.page > totalPages ? "registry.emptyPage" : query ? "noMatches" : "empty",
              )}
              action={
                query && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => changeSearch({ q: undefined, page: 1 })}
                  >
                    {t("registry.clearSearch")}
                  </Button>
                )
              }
            />
          ) : (
            <DataTable
              items={rows}
              getRowKey={(company) => company.publicId}
              minWidth="860px"
              mobileBreakpoint="lg"
              columns={[
                {
                  id: "name",
                  header: t("field.name"),
                  cell: (company) => (
                    <div className="flex items-center gap-2">
                      <Building2
                        size={16}
                        aria-hidden="true"
                        className="shrink-0 text-[var(--color-primary)]"
                      />
                      {companyLink(company.publicId, company.name)}
                    </div>
                  ),
                },
                {
                  id: "code",
                  header: t("field.companyCode"),
                  cell: (company) => <bdi>{company.companyCode}</bdi>,
                },
                { id: "country", header: t("field.country"), cell: (company) => company.country },
                {
                  id: "lifecycle",
                  header: t("lifecycle.title"),
                  cell: (company) => (
                    <Badge variant={company.lifecycleStatus === "ACTIVE" ? "success" : "default"}>
                      {t(`state.${company.lifecycleStatus}`)}
                    </Badge>
                  ),
                },
                {
                  id: "active",
                  header: t("registry.isActive"),
                  cell: (company) => t(company.isActive ? "yes" : "no"),
                },
                {
                  id: "created",
                  header: t("createdAt"),
                  cell: (company) => (
                    <time dateTime={company.createdAt}>{formatCreated(company.createdAt)}</time>
                  ),
                },
                {
                  id: "action",
                  header: t("registry.action"),
                  cell: (company) => companyLink(company.publicId, t("registry.view")),
                },
              ]}
              renderMobileItem={(company) => (
                <div className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      {companyLink(company.publicId, company.name)}
                    </div>
                    <Badge variant={company.lifecycleStatus === "ACTIVE" ? "success" : "default"}>
                      {t(`state.${company.lifecycleStatus}`)}
                    </Badge>
                  </div>
                  <p className="text-sm text-[var(--color-text-muted)]">
                    <bdi>{company.companyCode}</bdi> · {company.country} ·{" "}
                    {t(company.isActive ? "yes" : "no")}
                  </p>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    <time dateTime={company.createdAt}>{formatCreated(company.createdAt)}</time>
                  </p>
                  {companyLink(company.publicId, t("registry.view"))}
                </div>
              )}
            />
          )}
        </CardContent>
        {data && !waitingForSearch && !isError && (
          <TablePagination
            page={search.page}
            totalPages={totalPages}
            pageSize={pageSize}
            pageSizes={COMPANY_PAGE_SIZES}
            isFetching={isFetching}
            onPageChange={(page) => changeSearch({ page })}
            onPageSizeChange={(pageSize) => changeSearch({ pageSize, page: 1 })}
            text={{
              count: t("registry.count", { shown: rows.length, total: data.meta.total }),
              page: t("page", { page: search.page, total: totalPages }),
              pageSize: t("registry.pageSize"),
              navigation: t("pagination"),
              previous: t("previous"),
              next: t("next"),
            }}
          />
        )}
      </Card>
      <Dialog
        open={creating}
        dismissible={!saving}
        onClose={() => setCreating(false)}
        titleId={titleId}
        className="max-h-[90dvh] max-w-2xl space-y-4 overflow-y-auto"
      >
        <DialogTitle id={titleId}>{t("create")}</DialogTitle>
        <RegistryForm
          onCancel={() => setCreating(false)}
          onPendingChange={setSaving}
          onSaved={async (publicId) => {
            setCreating(false);
            await navigate({ to: "/platform/companies/$publicId", params: { publicId } });
          }}
        />
      </Dialog>
    </div>
  );
}

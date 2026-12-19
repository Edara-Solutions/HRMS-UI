import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Building2, ClipboardCheck, CreditCard, Pencil, Shield } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { SupportAccessCard } from "@/features/access-request";
import { RegistryForm } from "@/features/platform-company-registry";
import {
  accessRequestOperations,
  OperationRefusal,
  platformCompanyOperations as operations,
  usePlatformAccess,
} from "@/shared/api";
import { RouteAccessRefusal } from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";
import { formatInstant } from "@/shared/lib/format-instant";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card, CardContent } from "@/shared/ui/card";
import { Dialog, DialogTitle, useDialogIds } from "@/shared/ui/dialog";
import { InfoTip } from "@/shared/ui/info-tip";
import { PageHeader } from "@/shared/ui/page-header";
import { PageTabs } from "@/shared/ui/page-tabs";

import { companyQueries } from "../api/company-detail";
import { useCompanyCommands } from "../model/use-company-commands";
import { ActivationPanel } from "./activation-panel";
import { CompanyCommandDialog } from "./company-command-dialog";
import { Field } from "./field";
import { LifecycleCard } from "./lifecycle-card";
import { PolicyPanel } from "./policy-panel";
import { ReadPanel } from "./read-panel";
import { SubscriptionPanel } from "./subscription-panel";

interface Props {
  publicId: string;
  section: CompanySection;
  onSectionChange: (section: CompanySection) => void;
}
export const companySections = ["profile", "setup", "subscription", "access"] as const;
export type CompanySection = (typeof companySections)[number];
const sectionIcons = {
  profile: Building2,
  setup: ClipboardCheck,
  subscription: CreditCard,
  access: Shield,
};

export function PlatformCompanyDetailPage({ publicId, section, onSectionChange }: Props) {
  const { t } = useTranslation("platform-companies");
  const access = usePlatformAccess();
  const locale = usePreferencesStore((state) => state.locale);
  const commands = useCompanyCommands(publicId);
  const [editing, setEditing] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const tabsId = useId();
  const { titleId } = useDialogIds();
  const queries = companyQueries(access.user?.publicId ?? "", publicId);
  const {
    data: record,
    error: companyError,
    isPending,
    isFetching,
    refetch,
  } = useQuery({
    ...queries.company,
    enabled: !commands.deleted && access.availability(operations.company.key).state === "enabled",
  });
  const commercialEnabled =
    !commands.deleted && access.availability(operations.commercial.key).state === "enabled";
  const {
    data: commercial,
    error: commercialError,
    isPending: commercialPending,
    isFetching: commercialFetching,
    refetch: refetchCommercial,
  } = useQuery({ ...queries.commercial, enabled: commercialEnabled });
  if (
    !commands.deleted &&
    companyError instanceof OperationRefusal &&
    [403, 404].includes(companyError.status)
  )
    throw companyError;
  if (!access.user) return null;
  if (access.availability(operations.company.key).state === "hidden")
    throw new RouteAccessRefusal("platform");
  const blocked =
    commands.busy ||
    commands.failed ||
    editing ||
    isFetching ||
    !!companyError ||
    commercialFetching;
  const date = (value: string | null) => (value ? formatInstant(value, locale) : t("notProvided"));
  const update = access.availability(operations.update.key);
  const canSeeSetup = access.availability(operations.activation.key).state === "enabled";
  const canSeeSubscription =
    commercialEnabled || access.availability(operations.subscription.key).state === "enabled";
  const canSeeAccess = [
    operations.policy,
    operations.freeze,
    operations.unfreeze,
    operations.suspend,
    operations.unsuspend,
    operations.remove,
    accessRequestOperations.ownRequests,
  ].some(({ key }) => access.availability(key).state !== "hidden");
  const tabs: CompanySection[] = ["profile"];
  if (canSeeSetup) tabs.push("setup");
  if (canSeeSubscription) tabs.push("subscription");
  if (canSeeAccess) tabs.push("access");
  const activeSection = tabs.includes(section) ? section : "profile";
  return (
    <div className="mx-auto min-w-0 max-w-6xl space-y-6 [overflow-wrap:anywhere]">
      <Link
        to="/platform/companies"
        search={{ page: 1 }}
        className="inline-flex items-center gap-2 text-sm font-medium text-[var(--color-text-muted)] hover:text-[var(--color-primary)]"
      >
        <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
        {t("back")}
      </Link>
      <PageHeader
        title={record?.name ?? t("detail.title")}
        description={t("detail.description")}
        action={
          record &&
          !commands.deleted &&
          update.state !== "hidden" && (
            <Button
              intent="action"
              leadingIcon={<Pencil aria-hidden="true" size={14} />}
              disabled={blocked || update.state !== "enabled"}
              onClick={() => setEditOpen(true)}
            >
              {t("detail.edit")}
            </Button>
          )
        }
      />
      {commands.feedback && <p role={commands.failed ? "alert" : "status"}>{commands.feedback}</p>}
      {commands.failed && (
        <Button intent="action" disabled={commands.busy} onClick={() => void commands.reconcile()}>
          {t("reconcile")}
        </Button>
      )}
      {commands.deleted ? (
        <Card>
          <CardContent className="space-y-4 p-4">
            <p>{t("deleted")}</p>
            {access.availability(operations.restore.key).state !== "hidden" && (
              <Button
                intent="action"
                disabled={
                  blocked || access.availability(operations.restore.key).state !== "enabled"
                }
                onClick={() => commands.request({ command: "restore" })}
              >
                {t("action.restore")}
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          {record && !companyError && (
            <PageTabs
              id={tabsId}
              items={tabs.map((value) => {
                const Icon = sectionIcons[value];
                return {
                  value,
                  label: (
                    <span className="inline-flex items-center gap-2">
                      <Icon size={15} aria-hidden="true" />
                      {t(`detail.tab.${value}`)}
                    </span>
                  ),
                };
              })}
              value={activeSection}
              onValueChange={onSectionChange}
              ariaLabel={t("detail.sections")}
              className="max-sm:[&_[role=tablist]]:flex-wrap [&_[role=tab]]:max-w-full"
            />
          )}
          <div
            role={record && !companyError ? "tabpanel" : undefined}
            id={`${tabsId}-panel-profile`}
            aria-labelledby={record && !companyError ? `${tabsId}-tab-profile` : undefined}
            hidden={activeSection !== "profile" && !companyError}
          >
            <ReadPanel
              title={t("detail.profileTitle")}
              pending={isPending}
              error={companyError}
              retry={() => void refetch()}
            >
              {record && (
                <>
                  <dl className="grid gap-4 sm:grid-cols-3">
                    <Field label={t("field.country")} value={record.country} />
                    <Field label={t("field.phoneNumber")} value={<bdi>{record.phoneNumber}</bdi>} />
                    <Field
                      label={t("field.website")}
                      value={<bdi>{record.website ?? t("notProvided")}</bdi>}
                    />
                    <Field
                      label={t("field.addressLine")}
                      value={record.addressLine ?? t("notProvided")}
                    />
                    <Field
                      label={t("field.logo")}
                      value={<bdi>{record.logo ?? t("notProvided")}</bdi>}
                    />
                    <Field
                      label={
                        <span className="inline-flex items-center gap-1.5">
                          {t("field.timeZone")}
                          <InfoTip label={t("field.timeZoneInfoLabel")}>
                            {t("field.timeZoneInfo")}
                          </InfoTip>
                        </span>
                      }
                      value={<bdi>{record.timeZone}</bdi>}
                    />
                  </dl>
                  <section className="space-y-3 border-t border-[var(--color-border)] pt-4">
                    <h3 className="font-semibold">{t("detail.recordTitle")}</h3>
                    <dl className="grid gap-4 sm:grid-cols-3">
                      <Field
                        label={t("field.companyCode")}
                        value={<code dir="ltr">{record.companyCode}</code>}
                      />
                      <Field
                        label={t("lifecycle.title")}
                        value={
                          <Badge
                            variant={record.lifecycleStatus === "ACTIVE" ? "success" : "default"}
                          >
                            {t(`state.${record.lifecycleStatus}`)}
                          </Badge>
                        }
                      />
                      <Field
                        label={t("registry.isActive")}
                        value={t(record.isActive ? "yes" : "no")}
                      />
                      <Field label={t("activatedAt")} value={date(record.activatedAt)} />
                      <Field label={t("createdAt")} value={date(record.createdAt)} />
                      <Field label={t("updatedAt")} value={date(record.updatedAt)} />
                    </dl>
                  </section>
                </>
              )}
            </ReadPanel>
          </div>
          {record && !companyError && canSeeAccess && (
            <div
              role="tabpanel"
              id={`${tabsId}-panel-access`}
              aria-labelledby={`${tabsId}-tab-access`}
              hidden={activeSection !== "access"}
              className="space-y-4"
            >
              <LifecycleCard
                company={record}
                commercial={!commercialError ? commercial : undefined}
                missingConfig={
                  commercialEnabled &&
                  commercialError instanceof OperationRefusal &&
                  commercialError.status === 404
                }
                blocked={blocked}
                commands={commands}
              />
              <PolicyPanel queries={queries} blocked={blocked} commands={commands} />
              <SupportAccessCard
                companyPublicId={record.publicId}
                companyName={record.name}
                blocked={blocked}
              />
            </div>
          )}
          {record && !companyError && canSeeSetup && (
            <div
              role="tabpanel"
              id={`${tabsId}-panel-setup`}
              aria-labelledby={`${tabsId}-tab-setup`}
              hidden={activeSection !== "setup"}
            >
              <ActivationPanel
                queries={queries}
                company={record}
                blocked={blocked}
                commands={commands}
              />
            </div>
          )}
          {record && !companyError && canSeeSubscription && (
            <div
              role="tabpanel"
              id={`${tabsId}-panel-subscription`}
              aria-labelledby={`${tabsId}-tab-subscription`}
              hidden={activeSection !== "subscription"}
              className="space-y-4"
            >
              <SubscriptionPanel queries={queries} blocked={blocked} commands={commands} />
              {commercialEnabled && (
                <ReadPanel
                  title={t("commercial.title")}
                  pending={commercialPending}
                  error={commercialError}
                  retry={() => void refetchCommercial()}
                >
                  {commercial && (
                    <dl className="grid gap-4 sm:grid-cols-2">
                      <Field label={t("subscription.plan")} value={commercial.plan} />
                      <Field
                        label={t("subscription.status")}
                        value={t(`state.${commercial.subscriptionStatus}`)}
                      />
                      <Field
                        label={t("commercial.isFrozen")}
                        value={t(commercial.isFrozen ? "yes" : "no")}
                      />
                      <Field
                        label={t("commercial.isReadOnly")}
                        value={t(commercial.isReadOnly ? "yes" : "no")}
                      />
                      <Field
                        label={t("commercial.isBlocked")}
                        value={t(commercial.isBlocked ? "yes" : "no")}
                      />
                      <Field
                        label={t("commercial.isUnderMaintenance")}
                        value={t(commercial.isUnderMaintenance ? "yes" : "no")}
                      />
                      <Field
                        label={t("subscription.startDate")}
                        value={date(commercial.subscriptionStartDate)}
                      />
                      <Field
                        label={t("subscription.endDate")}
                        value={date(commercial.subscriptionEndDate)}
                      />
                      <Field
                        label={t("subscription.trialEndDate")}
                        value={date(commercial.trialEndDate)}
                      />
                    </dl>
                  )}
                </ReadPanel>
              )}
            </div>
          )}
        </>
      )}
      <Dialog
        open={editOpen && !!record && !commands.deleted && !companyError}
        onClose={() => setEditOpen(false)}
        dismissible={!editing}
        titleId={titleId}
        className="max-h-[90dvh] max-w-2xl overflow-y-auto"
      >
        {editOpen && record && (
          <div className="space-y-4">
            <DialogTitle id={titleId}>{t("detail.edit")}</DialogTitle>
            <RegistryForm
              company={record}
              disabled={commands.busy || commands.failed}
              onPendingChange={setEditing}
              onSaved={async () => setEditOpen(false)}
              onCancel={() => setEditOpen(false)}
            />
          </div>
        )}
      </Dialog>
      <CompanyCommandDialog name={record?.name ?? t("detail.title")} commands={commands} />
    </div>
  );
}

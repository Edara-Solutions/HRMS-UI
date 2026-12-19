import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { platformCompanyOperations as operations, usePlatformAccess } from "@/shared/api";
import { Badge } from "@/shared/ui/badge";

import type { companyQueries } from "../api/company-detail";
import type { useCompanyCommands } from "../model/use-company-commands";
import { Field } from "./field";
import { ReadPanel } from "./read-panel";
import { TransitionForm } from "./transition-form";
import { useCompanyDate } from "./use-company-date";

interface Props {
  queries: ReturnType<typeof companyQueries>;
  blocked: boolean;
  commands: ReturnType<typeof useCompanyCommands>;
}
export function SubscriptionPanel({ queries, blocked, commands }: Props) {
  const { t } = useTranslation("platform-companies");
  const access = usePlatformAccess();
  const date = useCompanyDate();
  const enabled = access.availability(operations.subscription.key).state === "enabled";
  const { data, error, isPending, isFetching, refetch } = useQuery({
    ...queries.subscription,
    enabled,
  });
  if (!enabled) return null;
  const extend = access.availability(operations.extendTrial.key);
  return (
    <ReadPanel
      title={t("subscription.title")}
      pending={isPending}
      error={error}
      retry={() => void refetch()}
    >
      {data && (
        <>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Field label={t("subscription.plan")} value={data.plan} />
            <Field
              label={t("subscription.status")}
              value={
                <Badge
                  variant={
                    data.status === "ACTIVE"
                      ? "success"
                      : data.status === "TRIAL"
                        ? "info"
                        : "default"
                  }
                >
                  {t(`state.${data.status}`)}
                </Badge>
              }
            />
            <Field label={t("subscription.startDate")} value={date(data.startDate)} />
            <Field label={t("subscription.endDate")} value={date(data.endDate)} />
            <Field
              label={t("subscription.initialTrialEndDate")}
              value={date(data.initialTrialEndDate)}
            />
            <Field label={t("subscription.trialEndDate")} value={date(data.trialEndDate)} />
          </dl>
          {extend.state !== "hidden" && (
            <TransitionForm
              kind="extendTrial"
              minimumDate={data.trialEndDate}
              disabled={
                blocked ||
                isFetching ||
                !!error ||
                data.status !== "TRIAL" ||
                extend.state !== "enabled"
              }
              request={commands.request}
            />
          )}
          <section className="space-y-3 border-t border-[var(--color-border)] pt-4">
            <h3 className="font-semibold">{t("subscription.history")}</h3>
            {data.history.length === 0 ? (
              <p className="text-[var(--color-text-muted)]">{t("subscription.noHistory")}</p>
            ) : (
              <ul className="divide-y divide-[var(--color-border)] rounded-[var(--radius-md)] border border-[var(--color-border)]">
                {data.history.map((entry) => (
                  <li key={entry.publicId} className="space-y-3 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">{t(`history.${entry.type}`)}</p>
                      <time
                        dateTime={entry.occurredAt}
                        className="text-xs text-[var(--color-text-muted)]"
                      >
                        {date(entry.occurredAt)}
                      </time>
                    </div>
                    <dl className="grid gap-3 sm:grid-cols-2">
                      <Field
                        label={t("subscription.status")}
                        value={
                          entry.oldStatus
                            ? t("history.change", {
                                from: t(`state.${entry.oldStatus}`),
                                to: t(`state.${entry.newStatus}`),
                              })
                            : t(`state.${entry.newStatus}`)
                        }
                      />
                      <Field
                        label={t("subscription.trialEndDate")}
                        value={
                          entry.oldTrialEndDate
                            ? t("history.change", {
                                from: date(entry.oldTrialEndDate),
                                to: date(entry.newTrialEndDate),
                              })
                            : date(entry.newTrialEndDate)
                        }
                      />
                    </dl>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </ReadPanel>
  );
}

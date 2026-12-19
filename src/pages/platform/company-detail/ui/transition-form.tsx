import { useState } from "react";
import { useTranslation } from "react-i18next";

import { platformCompanyOperations as operations } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { Button } from "@/shared/ui/button";
import { DateTimePicker, type DateTimePickerText } from "@/shared/ui/date-time-picker";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import type { PendingCommand } from "../model/use-company-commands";

interface Props {
  kind: "updatePolicy" | "extendTrial";
  disabled: boolean;
  request: (item: PendingCommand) => void;
  minimumDate?: string;
}
export function TransitionForm({ kind, disabled, request, minimumDate }: Props) {
  const { t } = useTranslation(["platform-companies", "common"]);
  const locale = usePreferencesStore((state) => state.locale);
  const [values, setValues] = useState({
    mode: "NORMAL",
    reason: "",
    from: "",
    until: "",
    note: "",
  });
  const { mode, reason, from, until, note } = values;
  const [invalid, setInvalid] = useState(false);
  const policy = kind === "updatePolicy";
  const fromLabel = t(policy ? "policy.effectiveFrom" : "subscription.trialEndDate");
  const validateTrialEnd = (value: string | undefined) =>
    value && minimumDate && Date.parse(value) <= Date.parse(minimumDate)
      ? t("subscription.trialAfterCurrent")
      : undefined;
  const validatePolicyEnd = (value: string | undefined) =>
    value && from && Date.parse(value) <= Date.parse(from) ? t("policy.endAfterStart") : undefined;
  const pickerText: Partial<DateTimePickerText> = {
    placeholder: t("dateTime.placeholder"),
    hour: t("dateTime.hour"),
    minute: t("dateTime.minute"),
    minuteHint: t("dateTime.minuteHint"),
    period: t("dateTime.period"),
    previousMonth: t("common:datePicker.previousMonth"),
    nextMonth: t("common:datePicker.nextMonth"),
    clear: t("common:datePicker.clear"),
    cancel: t("common:datePicker.cancel"),
    apply: t("dateTime.apply"),
  };
  return (
    <form
      className="grid gap-4 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-2)] p-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const body = policy
          ? {
              mode,
              reason,
              effectiveFrom: from,
              effectiveUntil: until || null,
              note: note || null,
            }
          : { trialEndDate: from, reason };
        const parsed = operations[kind].requestSchema.shape.body.safeParse(body);
        const orderError = policy ? validatePolicyEnd(until) : validateTrialEnd(from);
        const ordered = !orderError;
        setInvalid(!parsed.success || !ordered);
        if (parsed.success && ordered) request({ command: kind, body: parsed.data });
      }}
    >
      <h3 className="font-semibold sm:col-span-2">{t(`action.${kind}`)}</h3>
      {policy && (
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="policy-mode">{t("policy.configuredMode")}</Label>
          <select
            id="policy-mode"
            value={mode}
            disabled={disabled}
            onChange={(event) => setValues({ ...values, mode: event.target.value })}
            className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-2"
          >
            {["NORMAL", "READ_ONLY", "FROZEN", "BLOCKED", "MAINTENANCE"].map((value) => (
              <option key={value} value={value}>
                {t(`mode.${value}`)}
              </option>
            ))}
          </select>
        </div>
      )}
      <DateTimePicker
        id={`${kind}-date`}
        label={fromLabel}
        description={t("dateTime.description", { field: fromLabel })}
        value={from || undefined}
        locale={locale}
        text={pickerText}
        showDateEdge={false}
        disabled={disabled}
        validate={policy ? undefined : validateTrialEnd}
        onChange={(value) => {
          setValues({ ...values, from: value ?? "" });
          setInvalid(false);
        }}
      />
      {policy && (
        <DateTimePicker
          id="policy-until"
          label={t("policy.effectiveUntil")}
          description={t("dateTime.description", { field: t("policy.effectiveUntil") })}
          value={until || undefined}
          locale={locale}
          text={pickerText}
          boundary="to"
          showDateEdge={false}
          disabled={disabled}
          validate={validatePolicyEnd}
          onChange={(value) => {
            setValues({ ...values, until: value ?? "" });
            setInvalid(false);
          }}
        />
      )}
      <div className="space-y-1.5">
        <Label htmlFor={`${kind}-reason`}>{t("reason")}</Label>
        <Input
          id={`${kind}-reason`}
          value={reason}
          maxLength={255}
          required
          disabled={disabled}
          onChange={(event) => setValues({ ...values, reason: event.target.value })}
        />
      </div>
      {policy && (
        <div className="space-y-1.5">
          <Label htmlFor="policy-note">{t("note")}</Label>
          <Input
            id="policy-note"
            value={note}
            maxLength={1000}
            disabled={disabled}
            onChange={(event) => setValues({ ...values, note: event.target.value })}
          />
        </div>
      )}
      {invalid && (
        <p role="alert" className="text-[var(--color-danger)] sm:col-span-2">
          {(policy ? validatePolicyEnd(until) : validateTrialEnd(from)) ?? t("invalid")}
        </p>
      )}
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" intent="action" disabled={disabled}>
          {t(`action.${kind}`)}
        </Button>
      </div>
    </form>
  );
}

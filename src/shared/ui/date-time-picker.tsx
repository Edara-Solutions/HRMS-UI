import { CalendarDays } from "lucide-react";
import { useState } from "react";

import type { SupportedLocale } from "@/shared/i18n";
import { type DateEdgeType, type DateEdgeValue, toDateEdgeValue } from "@/shared/lib/date-edge";

import { Button } from "./button";
import { CalendarGrid, dateFormatterFor, EdgeDateTypeField, parseDateValue } from "./date-picker";
import { Dialog, DialogDescription, DialogTitle, useDialogIds } from "./dialog";
import { Input } from "./input";
import { Label } from "./label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

/** Which end of a range this picker sets — the time an empty picker opens on. */
export type DateTimeBoundary = "from" | "to";

/** Every word the picker renders, so a caller can hand it copy already in the reader's locale. */
export interface DateTimePickerText {
  description: string;
  placeholder: string;
  hour: string;
  minute: string;
  minuteHint: string;
  period: string;
  previousMonth: string;
  nextMonth: string;
  clear: string;
  cancel: string;
  apply: string;
}

const defaultText: DateTimePickerText = {
  description: "Select the date and time for this field.",
  placeholder: "Choose date and time",
  hour: "Hour",
  minute: "Minute",
  minuteHint: "00-59",
  period: "AM / PM",
  previousMonth: "Previous month",
  nextMonth: "Next month",
  clear: "Clear",
  cancel: "Cancel",
  apply: "Apply date",
};

function formatDateTimeValue(
  value: string | undefined,
  locale: SupportedLocale,
  fallback: string,
): string {
  const date = parseDateValue(value);
  if (!date) return fallback;
  return dateFormatterFor(locale, "instant", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

function toTwelveHour(hour: number): number {
  return hour % 12 || 12;
}

function timePeriod(hour: number): "AM" | "PM" {
  return hour < 12 ? "AM" : "PM";
}

interface DateTimePickerProps {
  id: string;
  label?: string;
  value: string | undefined;
  onChange: (nextValue: string | undefined) => void;
  edgeDateType?: DateEdgeType;
  onEdgeDateTypeChange?: (nextValue: DateEdgeType) => void;
  onEdgeValueChange?: (nextValue: DateEdgeValue | undefined) => void;
  boundary?: DateTimeBoundary;
  /** Which calendar the month, weekday and day names are spelled in. */
  locale?: SupportedLocale;
  /** Translated copy; anything left out keeps the English default. */
  text?: Partial<DateTimePickerText>;
  description?: string;
  placeholder?: string;
  disabled?: boolean;
  validate?: (value: string | undefined) => string | undefined;
  showDateEdge?: boolean;
}

export function DateTimePicker({
  id,
  label,
  value,
  onChange,
  edgeDateType = "inclusive",
  onEdgeDateTypeChange,
  onEdgeValueChange,
  boundary = "from",
  locale = "en",
  text,
  description,
  placeholder,
  disabled = false,
  validate,
  showDateEdge = true,
}: DateTimePickerProps) {
  const { titleId, descriptionId } = useDialogIds();
  const copy = { ...defaultText, ...text };
  const pickerDescription = description ?? copy.description;
  const pickerPlaceholder = placeholder ?? copy.placeholder;
  const accessibleLabel = label ?? pickerPlaceholder;
  const parsedValue = parseDateValue(value);
  const initialDraft = parsedValue ?? new Date();
  const [open, setOpen] = useState(false);
  const [validateDraft, setValidateDraft] = useState(false);
  const [draft, setDraft] = useState<Date | undefined>(parsedValue);
  const [draftEdgeDateType, setDraftEdgeDateType] = useState<DateEdgeType>(edgeDateType);
  const [minuteInput, setMinuteInput] = useState(() => String(initialDraft.getMinutes()));
  const [month, setMonth] = useState(
    () => new Date(initialDraft.getFullYear(), initialDraft.getMonth(), 1),
  );

  function defaultDraft(): Date {
    const nextDraft = new Date();
    nextDraft.setHours(boundary === "from" ? 0 : 23, boundary === "from" ? 0 : 59, 0, 0);
    return nextDraft;
  }

  function openPicker() {
    const nextDraft = parseDateValue(value) ?? defaultDraft();
    setDraft(nextDraft);
    setDraftEdgeDateType(edgeDateType);
    setMinuteInput(String(nextDraft.getMinutes()));
    setMonth(new Date(nextDraft.getFullYear(), nextDraft.getMonth(), 1));
    setValidateDraft(false);
    setOpen(true);
  }

  function selectDay(day: number) {
    setDraft((current) => {
      const source = current ?? defaultDraft();
      return new Date(
        month.getFullYear(),
        month.getMonth(),
        day,
        source.getHours(),
        source.getMinutes(),
      );
    });
  }

  function updateHour(nextValue: string) {
    setDraft((current) => {
      const source = current ?? defaultDraft();
      const next = new Date(source);
      const hour = Number(nextValue);
      const period = timePeriod(source.getHours());
      next.setHours(period === "AM" ? (hour === 12 ? 0 : hour) : hour === 12 ? 12 : hour + 12);
      return next;
    });
  }

  function updateMinutes(nextValue: string) {
    if (!/^\d{0,2}$/.test(nextValue)) return;
    setMinuteInput(nextValue);
    if (nextValue === "") return;
    const minutes = Number(nextValue);
    if (minutes > 59) return;
    setDraft((current) => {
      const next = new Date(current ?? defaultDraft());
      next.setMinutes(minutes);
      return next;
    });
  }

  function updatePeriod(period: "AM" | "PM") {
    setDraft((current) => {
      const source = current ?? defaultDraft();
      const next = new Date(source);
      const hour = toTwelveHour(source.getHours());
      next.setHours(period === "AM" ? (hour === 12 ? 0 : hour) : hour === 12 ? 12 : hour + 12);
      return next;
    });
  }

  const draftError = validateDraft ? validate?.(draft?.toISOString()) : undefined;

  return (
    <div className={label ? "min-h-[74px]" : undefined}>
      {label ? <Label htmlFor={id}>{label}</Label> : null}
      <Button
        id={id}
        type="button"
        variant="secondary"
        size="md"
        disabled={disabled}
        className={
          label
            ? "mt-1.5 w-full min-w-0 justify-start font-normal [&>span]:min-w-0"
            : "w-full min-w-0 justify-start font-normal [&>span]:min-w-0"
        }
        aria-label={accessibleLabel}
        leadingIcon={<CalendarDays size={15} aria-hidden="true" />}
        onClick={openPicker}
      >
        <span
          className={
            value
              ? "min-w-0 truncate text-[var(--color-text)]"
              : "min-w-0 truncate text-[var(--color-text-faint)]"
          }
        >
          {value ? formatDateTimeValue(value, locale, pickerPlaceholder) : pickerPlaceholder}
        </span>
      </Button>
      {label ? <span className="mt-1 block min-h-5" aria-hidden="true" /> : null}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        titleId={titleId}
        descriptionId={descriptionId}
        className="max-h-[90dvh] max-w-[440px] overflow-y-auto p-5 sm:p-6"
      >
        <DialogTitle id={titleId} className="tracking-[-0.02em]">
          {accessibleLabel}
        </DialogTitle>
        <DialogDescription id={descriptionId}>{pickerDescription}</DialogDescription>
        <div className="mt-5">
          <CalendarGrid
            month={month}
            selected={draft}
            onMonthChange={setMonth}
            onSelectDay={selectDay}
            locale={locale}
            previousMonthLabel={copy.previousMonth}
            nextMonthLabel={copy.nextMonth}
          />
        </div>
        <div className="mt-5 grid grid-cols-3 gap-3">
          <div>
            <Label className="block text-xs" htmlFor={`${id}-hour`}>
              {copy.hour}
            </Label>
            <Select
              value={draft ? String(toTwelveHour(draft.getHours())) : ""}
              onValueChange={updateHour}
            >
              <SelectTrigger id={`${id}-hour`} className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 12 }, (_, index) => index + 1).map((hour) => (
                  <SelectItem key={hour} value={String(hour)}>
                    {String(hour).padStart(2, "0")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="block text-xs" htmlFor={`${id}-minute`}>
              {copy.minute}
            </Label>
            <Input
              id={`${id}-minute`}
              className="mt-1.5 tabular-nums"
              value={minuteInput}
              inputMode="numeric"
              maxLength={2}
              placeholder="00"
              aria-describedby={`${id}-minute-hint`}
              onChange={(event) => updateMinutes(event.target.value)}
              onBlur={() => {
                if (minuteInput === "" && draft) setMinuteInput(String(draft.getMinutes()));
              }}
            />
            <span
              id={`${id}-minute-hint`}
              className="mt-1 block text-[11px] text-[var(--color-text-faint)]"
            >
              {copy.minuteHint}
            </span>
          </div>
          <div>
            <Label className="block text-xs" htmlFor={`${id}-period`}>
              {copy.period}
            </Label>
            <Select
              value={draft ? timePeriod(draft.getHours()) : ""}
              onValueChange={(nextValue) => {
                if (nextValue === "AM" || nextValue === "PM") updatePeriod(nextValue);
              }}
            >
              <SelectTrigger id={`${id}-period`} className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="AM">AM</SelectItem>
                <SelectItem value="PM">PM</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        {showDateEdge && (
          <EdgeDateTypeField
            id={`${id}-edge`}
            value={draftEdgeDateType}
            onValueChange={setDraftEdgeDateType}
          />
        )}
        {draftError && (
          <p role="alert" className="mt-3 text-sm text-[var(--color-danger)]">
            {draftError}
          </p>
        )}
        <div className="mt-5 flex items-center justify-between gap-2 border-t border-[var(--color-border)] pt-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setDraft(undefined);
              setMinuteInput("");
            }}
          >
            {copy.clear}
          </Button>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>
              {copy.cancel}
            </Button>
            <Button
              size="sm"
              onClick={() => {
                const nextValue = draft?.toISOString();
                if (validate?.(nextValue)) {
                  setValidateDraft(true);
                  return;
                }
                if (onEdgeValueChange) {
                  onEdgeValueChange(toDateEdgeValue(nextValue, draftEdgeDateType));
                } else {
                  onChange(nextValue);
                  onEdgeDateTypeChange?.(draftEdgeDateType);
                }
                setOpen(false);
              }}
            >
              {copy.apply}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

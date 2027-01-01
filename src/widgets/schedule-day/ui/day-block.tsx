import { useTranslation } from "react-i18next";

import { cn } from "@/shared/lib/cn";

import type { DayTone } from "../model/day";
import { ReasonMarks } from "./reason-marks";
import type { DayDescription } from "./use-day-words";

/** On site is filled, remote outlined and no schedule dashed. */
const toneClassName: Record<DayTone, string> = {
  onsite: "bg-[color-mix(in_srgb,var(--color-primary)_12%,var(--color-surface))]",
  remote:
    "bg-[var(--color-surface)] ring-[1.5px] ring-inset ring-[color-mix(in_srgb,var(--color-primary)_45%,transparent)]",
  off: "text-[var(--color-text-muted)]",
  none: "border border-dashed border-[var(--color-text-faint)]",
  outside: "text-[var(--color-text-muted)]",
};

/** A calendar column with no work is hatched from top to bottom. */
const hatch =
  "bg-[repeating-linear-gradient(135deg,color-mix(in_srgb,var(--color-text-muted)_11%,transparent)_0_1px,transparent_1px_8px)]";

/** The day to look at first: filled on site, strongly outlined when remote. */
const strongClassName: Partial<Record<DayTone, string>> = {
  onsite:
    "bg-[var(--color-primary)] text-[var(--color-on-primary)] [&_*]:text-[var(--color-on-primary)]",
  remote: "ring-2 ring-[var(--color-primary)] text-[var(--color-primary)]",
};

/**
 * A column's time. The calendar sets `--time` smaller where one does not fit its column at these
 * sizes.
 */
const timeSize =
  "text-[length:var(--time,0.875rem)] max-md:text-[length:var(--time,0.75rem)] max-[22.5rem]:text-[length:var(--time,0.6875rem)] max-[22.5rem]:tracking-tight";
const noteSize = "text-[length:clamp(0.5625rem,22cqw,0.6875rem)]";

interface DayBlockProps {
  description: DayDescription;
  /** A `column` stacks the hours in a calendar; a `band` runs along a row of days. */
  variant: "column" | "band";
  strong?: boolean;
  /** The hours alone, for a column too short for words beside them. */
  bare?: boolean;
  className?: string;
}

/** One day's hours, place and reasons, as every calendar and table shows it. */
export function DayBlock({ description, variant, strong, bare, className }: DayBlockProps) {
  const { t } = useTranslation("schedule");
  const { tone, working, label, blockPlace, elsewhere, periods, reasons } = description;
  const column = variant === "column";
  // A band keeps to two lines, so a remark there stands in for "On site" at the usual Branch.
  const placeUnsaid =
    !column &&
    tone === "onsite" &&
    !elsewhere &&
    (periods.length > 1 || reasons.some(({ kind }) => kind === "holiday" || kind === "night"));
  const second = column ? "" : "text-[11px]";
  // Spans throughout, so that a screen may make the whole day a button.
  return (
    <span
      data-block
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-md)] text-start leading-snug",
        column
          ? "justify-start gap-0.5 px-[min(0.625rem,9cqw)] py-2 text-xs max-md:items-center max-md:px-0.5 max-md:text-center max-md:text-[11px] max-[22.5rem]:px-0"
          : "min-h-[46px] justify-center px-2 py-1 text-xs",
        toneClassName[tone],
        column && (tone === "off" || tone === "outside") && hatch,
        bare && "py-1.5",
        strong && strongClassName[tone],
        className,
      )}
    >
      {periods.map((period, index) => (
        <span
          key={period.text}
          data-period
          className={cn(
            "font-semibold tabular-nums",
            column
              ? // Sized from the column, so that a time fits it whatever the font.
                "flex shrink-0 flex-col self-stretch leading-tight [container-type:inline-size]"
              : "text-[13px]",
            // Periods sharing a block are ruled apart.
            column && index > 0 && "border-t border-[currentColor] pt-0.5",
          )}
        >
          {column ? (
            <>
              <span data-time className={timeSize}>
                {period.start}
              </span>
              <span className="sr-only">–</span>
              <span data-time className={timeSize}>
                {period.end}
              </span>
            </>
          ) : (
            period.text
          )}
          {period.note && (
            <span data-words className={cn("font-normal", column ? noteSize : "text-[11px]")}>
              {period.note}
            </span>
          )}
        </span>
      ))}
      {bare ? null : column ? (
        <>
          {working ? (
            <span data-words className="min-w-0 max-w-full text-[var(--color-text-muted)]">
              {blockPlace}
            </span>
          ) : (
            <span className="min-w-0 break-words font-medium max-md:font-normal">
              <span className={cn(tone === "off" ? "" : "max-md:hidden")}>{label}</span>
              {tone !== "off" && (
                <span
                  aria-hidden="true"
                  className="text-[10px] tracking-tight max-[22.5rem]:text-[9px] md:hidden"
                >
                  {tone === "none" ? t("day.noneColumn") : t("day.outsideShort")}
                </span>
              )}
            </span>
          )}
          <ReasonMarks
            reasons={reasons}
            variant="block"
            className="text-[var(--color-text-muted)] max-md:justify-center max-md:gap-x-1"
          />
        </>
      ) : working ? (
        <span
          className={cn("flex min-w-0 flex-wrap gap-x-1.5 text-[var(--color-text-muted)]", second)}
        >
          <ReasonMarks reasons={reasons} variant="row" className="gap-x-1.5" />
          <span className={cn("min-w-0 break-words", placeUnsaid && "sr-only")}>{blockPlace}</span>
        </span>
      ) : (
        <>
          <span className={cn("min-w-0 break-words", second)}>
            {tone === "none" ? t("day.noneShort") : label}
          </span>
          <ReasonMarks reasons={reasons} variant="row" className={second} />
        </>
      )}
    </span>
  );
}

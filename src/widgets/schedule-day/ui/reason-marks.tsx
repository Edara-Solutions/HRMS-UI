import { Check, Clock, Flag, type LucideIcon, Moon, Pencil } from "lucide-react";
import { useTranslation } from "react-i18next";

import { cn } from "@/shared/lib/cn";

import type { DayDescription, ReasonKind } from "./use-day-words";

const icons: Record<ReasonKind, LucideIcon> = {
  holiday: Flag,
  changed: Pencil,
  corrected: Check,
  clock: Clock,
  night: Moon,
};

interface ReasonMarksProps {
  reasons: DayDescription["reasons"];
  /**
   * `words` says each reason in full. A `block` shows it briefly, by its mark alone on a phone, and
   * a `row` briefly; both keep the full words for screen readers.
   */
  variant?: "words" | "block" | "row";
  className?: string;
}

/** Why a day is what it is, each reason with its mark. */
export function ReasonMarks({ reasons, variant = "words", className }: ReasonMarksProps) {
  const { t } = useTranslation("schedule");
  if (!reasons.length) return null;
  return (
    <span className={cn("flex min-w-0 flex-wrap gap-x-3 gap-y-1", className)}>
      {reasons.map(({ kind, text, short }) => {
        const Icon = icons[kind];
        return (
          <span
            key={`${kind}-${text}`}
            // In a row a word too long to stand beside its mark goes under it, unbroken.
            className={cn("flex min-w-0 items-center gap-x-1", variant === "row" && "flex-wrap")}
            title={text}
          >
            <Icon size={12} aria-hidden="true" className="shrink-0" />
            {variant === "words" ? (
              <>
                {kind === "holiday" && (
                  <span className="sr-only">{t("day.holiday", { name: "" })}</span>
                )}
                <span className="min-w-0 break-words">{text}</span>
              </>
            ) : (
              <>
                <span className="sr-only">
                  {kind === "holiday" ? t("day.holiday", { name: text }) : text}
                </span>
                <span
                  data-words
                  aria-hidden="true"
                  className={cn("min-w-0", variant === "block" ? "max-md:hidden" : "break-words")}
                >
                  {short}
                </span>
              </>
            )}
          </span>
        );
      })}
    </span>
  );
}

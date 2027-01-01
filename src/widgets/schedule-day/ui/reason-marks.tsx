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
  /** `icons` keeps the words for screen readers only, where there is no room for them. */
  variant?: "words" | "fit" | "icons";
  className?: string;
}

/** Why a day is what it is, each reason with its mark. */
export function ReasonMarks({ reasons, variant = "words", className }: ReasonMarksProps) {
  const { t } = useTranslation("schedule");
  if (!reasons.length) return null;
  return (
    <span className={cn("flex min-w-0 flex-wrap gap-x-3 gap-y-1", className)}>
      {reasons.map(({ kind, text }) => {
        const Icon = icons[kind];
        return (
          <span key={`${kind}-${text}`} className="flex min-w-0 items-center gap-1" title={text}>
            <Icon size={13} aria-hidden="true" className="shrink-0" />
            {kind === "holiday" && (
              <span className="sr-only">{t("day.holiday", { name: "" })}</span>
            )}
            <span
              className={cn(
                variant === "icons" && "sr-only",
                variant === "fit" && "max-sm:sr-only",
                "min-w-0 break-words",
              )}
            >
              {text}
            </span>
          </span>
        );
      })}
    </span>
  );
}

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";

import { useDayWords } from "./use-day-words";

interface WeekNavProps {
  from: string;
  to: string;
  onPrevious: () => void;
  onNext: () => void;
  /** Absent while today is already on screen. */
  onToday?: () => void;
}

export function WeekNav({ from, to, onPrevious, onNext, onToday }: WeekNavProps) {
  const { t } = useTranslation("schedule");
  const { weekRange } = useDayWords();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* The arrows never part from their week; Today takes a line of its own when it must. */}
      <div className="flex items-center gap-1">
        <Button
          intent="toggle"
          size="iconSm"
          iconOnly
          aria-label={t("week.previous")}
          onClick={onPrevious}
          leadingIcon={<ChevronLeft size={16} className="rtl:rotate-180" />}
        />
        <h2 className="text-center text-sm font-semibold tabular-nums" aria-live="polite">
          {weekRange(from, to)}
        </h2>
        <Button
          intent="toggle"
          size="iconSm"
          iconOnly
          aria-label={t("week.next")}
          onClick={onNext}
          leadingIcon={<ChevronRight size={16} className="rtl:rotate-180" />}
        />
      </div>
      {onToday && (
        <Button variant="secondary" size="sm" onClick={onToday}>
          {t("week.today")}
        </Button>
      )}
    </div>
  );
}

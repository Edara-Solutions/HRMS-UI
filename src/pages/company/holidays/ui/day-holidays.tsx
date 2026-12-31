import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { Button } from "@/shared/ui/button";

import type { Holiday } from "../api/holidays";
import { fullDate } from "../model/format";
import { isStacked } from "./day-cell";
import { HolidayRows } from "./holiday-rows";

interface DayHolidaysProps {
  date: string;
  holidays: readonly Holiday[];
  onOpen: (holiday: Holiday) => void;
  onClose: () => void;
}

/** A day that holds more than one holiday, for one to be chosen. */
export function DayHolidays({ date, holidays, onOpen, onClose }: DayHolidaysProps) {
  const { t } = useTranslation("holidays");
  const locale = usePreferencesStore((state) => state.locale);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
    if (isStacked()) titleRef.current?.scrollIntoView?.({ block: "start" });
  }, []);
  return (
    <section aria-labelledby="holidays-day" className="space-y-3">
      <h2
        id="holidays-day"
        ref={titleRef}
        tabIndex={-1}
        className="scroll-mt-4 text-[13.5px] font-semibold outline-none"
      >
        {t("onDay", { date: fullDate(date, locale) })}
      </h2>
      <HolidayRows holidays={holidays} onOpen={onOpen} />
      <Button intent="dismissive" onClick={onClose}>
        {t("dismiss")}
      </Button>
    </section>
  );
}

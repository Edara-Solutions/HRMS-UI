import { useTranslation } from "react-i18next";

import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";

import type { Holiday } from "../api/holidays";
import { comingHolidays } from "../model/calendar";
import { RemovedHolidays } from "./correction-history";
import { HolidayRows } from "./holiday-rows";

interface ComingUpProps {
  identity: string;
  year: number;
  today: string;
  holidays: readonly Holiday[];
  onOpen: (holiday: Holiday) => void;
  /** Those corrections took out of the year. */
  removed: readonly Holiday[];
  /** All the records corrections replaced, for what led to those. */
  earlier: readonly Holiday[];
  /** Copying last year's, offered while this one is empty. */
  offer?: { total: number; onCopy: () => void };
}

const COMING_SHOWN = 6;

export function ComingUp({
  identity,
  year,
  today,
  holidays,
  removed,
  earlier,
  onOpen,
  offer,
}: ComingUpProps) {
  const { t } = useTranslation("holidays");
  const coming = comingHolidays(holidays, today).slice(0, COMING_SHOWN);
  return (
    <section aria-labelledby="holidays-next">
      <h2 id="holidays-next" className="mb-3 text-[13.5px] font-semibold">
        {t("next")}
      </h2>
      {offer ? (
        <div className="space-y-3">
          <p className="text-sm text-[var(--color-text-muted)]">
            {t("copy.offer", { year, from: year - 1, total: offer.total })}
          </p>
          <Button data-copy onClick={offer.onCopy}>
            {t("copy.from", { year: year - 1 })}
          </Button>
        </div>
      ) : coming.length === 0 ? (
        <p className="text-sm text-[var(--color-text-muted)]">{t("nextNone", { year })}</p>
      ) : (
        <HolidayRows holidays={coming} onOpen={onOpen} />
      )}
      <p className="mt-4 hidden text-xs text-[var(--color-text-muted)] lg:block">{t("hint")}</p>
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--color-text-muted)]">
        {(
          [
            ["key.all", "bg-[var(--color-primary-fill)]"],
            ["key.some", "bg-[var(--color-primary-soft)]"],
            ["key.past", "bg-[var(--color-surface-2)]"],
          ] as const
        ).map(([key, fill]) => (
          <li key={key} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("h-2.5 w-4 rounded-[3px]", fill)} />
            {t(key)}
          </li>
        ))}
      </ul>
      {removed.length > 0 && (
        <div className="mt-4">
          <RemovedHolidays identity={identity} year={year} records={removed} earlier={earlier} />
        </div>
      )}
    </section>
  );
}

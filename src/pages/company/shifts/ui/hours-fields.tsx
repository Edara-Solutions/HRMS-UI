import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";

import { DAY_HOURS, isOnly, NIGHT_HOURS, type Period } from "../model/shift-week";
import { About } from "./about";
import { PeriodFields } from "./period-fields";
import { Problem } from "./problem";
import { useShiftWords } from "./use-shift-words";

interface HoursFieldsProps {
  /** "Usual hours", or a Rotation's "Day hours" and "Night hours". */
  title: string;
  topic: "usualHours" | "dayHours" | "nightHours";
  periods: Period[];
  onChange: (periods: Period[]) => void;
  /** What is wrong with these hours, already translated. */
  problem: string | null;
  /** Offers the day and the night hours in one press each. */
  quick?: boolean;
  about?: ReactNode;
}

/** The hours many days follow, typed once. */
export function HoursFields(props: HoursFieldsProps) {
  const { title, topic, periods, onChange, problem, quick = false, about } = props;
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  const problemId = `${useId()}-problem`;

  // A second period is kept; if it no longer fits, the usual message says so.
  const offer = (name: string, hours: Period) => (
    <Button
      intent="action"
      size="sm"
      pressed={isOnly(periods, hours)}
      onClick={() => onChange([{ ...hours }, ...periods.slice(1)])}
    >
      {name} {words.range(hours)}
    </Button>
  );

  return (
    <div className="space-y-2">
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        {title}
        <About topic={topic} name={title} />
      </p>
      {quick && (
        <div role="group" aria-label={t("shifts.quick.label")} className="flex flex-wrap gap-1">
          {offer(t("shifts.quick.day"), DAY_HOURS)}
          {offer(t("shifts.quick.night"), NIGHT_HOURS)}
        </div>
      )}
      <PeriodFields
        periods={periods}
        what={title}
        problemId={problem ? problemId : undefined}
        onChange={onChange}
        about={about}
      />
      {problem && <Problem id={problemId}>{problem}</Problem>}
    </div>
  );
}

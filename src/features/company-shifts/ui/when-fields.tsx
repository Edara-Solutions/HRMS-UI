import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";

import type { DateProblem, When } from "../model/change-dates";
import { DateField } from "./date-field";
import { Problem } from "./problem";

const kinds = ["today", "date", "while"] as const;

interface WhenFieldsProps {
  when: When;
  /** The Company's day, the earliest a change can start. */
  today: string;
  problems: { from?: DateProblem; to?: DateProblem };
  /** What else is wrong with each date, already translated: a refusal, or a night too close. */
  refused: { from: string | null; to: string | null };
  /** Missing dates are said only once a save has asked for them. */
  submitted: boolean;
  onChange: (when: When) => void;
  /** Begins the two date fields' ids. */
  idPrefix: string;
  /** What each date picker says it is for, when it is not the new hours. */
  pick?: Record<"from" | "to", string>;
  /** Explains the question, beside its title. */
  about?: ReactNode;
}

/** "When should this start?": today, on a date, or from a first to a last day. */
export function WhenFields(props: WhenFieldsProps) {
  const { when, today, problems, refused, submitted, onChange, idPrefix, pick, about } = props;
  const { t } = useTranslation("organization");

  function message(problem: DateProblem | undefined) {
    if (!problem || (problem.code === "missing" && !submitted)) {
      return null;
    }
    return t(`shifts.when.${problem.code}`);
  }

  function field(end: "from" | "to") {
    const said = [message(problems[end]), refused[end]].filter((text) => text !== null);
    return (
      <div className="space-y-1">
        <DateField
          id={`${idPrefix}-${end}`}
          label={t(`shifts.when.${end}`)}
          description={pick?.[end] ?? t(`shifts.when.${end}Pick`)}
          today={today}
          min={end === "from" ? today : (when.from ?? today)}
          value={when[end]}
          onChange={(value) => onChange({ ...when, [end]: value })}
        />
        {said.map((text) => (
          <Problem key={text}>{text}</Problem>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          {t("shifts.when.title")}
          {about}
        </p>
        <div role="group" aria-label={t("shifts.when.title")} className="flex flex-wrap gap-1">
          {kinds.map((kind) => (
            <Button
              key={kind}
              intent="action"
              size="sm"
              data-when={kind}
              pressed={when.kind === kind}
              onClick={() => onChange({ ...when, kind })}
            >
              {t(`shifts.when.kind.${kind}`)}
            </Button>
          ))}
        </div>
      </div>
      {/* With "Today" there is no date to pick, and a refusal is said here. */}
      {when.kind === "today" && refused.from && <Problem>{refused.from}</Problem>}
      {when.kind !== "today" && field("from")}
      {when.kind === "while" && field("to")}
    </div>
  );
}

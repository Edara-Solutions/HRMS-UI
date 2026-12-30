import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";

import { readEveryone } from "../api/people-schedules";
import type { ScheduledPerson } from "../model/assignment";
import { bulkLimit } from "../model/bulk";
import type { ShiftAssignmentsSearch } from "../model/page-search";

const filtersOf = ({ q, branch, department, shift, only }: ShiftAssignmentsSearch) =>
  JSON.stringify([q, branch, department, shift, only]);

/** Everyone the filters match, up to what can be assigned at once. */
export function useChooseEveryone(
  search: ShiftAssignmentsSearch,
  today: string,
  onChosen: (people: ScheduledPerson[]) => void,
) {
  // As the page is filtered now, for an answer that was asked for earlier.
  const filtered = useRef("");
  useEffect(() => {
    filtered.current = filtersOf(search);
  });
  const everyone = useMutation({
    mutationFn: (asked: ShiftAssignmentsSearch) => readEveryone(asked, today),
    onSuccess: (people, asked) => {
      if (filtersOf(asked) === filtered.current) onChosen(people);
    },
  });
  const [overLimit, setOverLimit] = useState(false);
  return {
    overLimit,
    failed: everyone.isError,
    pending: everyone.isPending,
    choose(total: number) {
      if (total > bulkLimit) setOverLimit(true);
      else everyone.mutate(search);
    },
    reset() {
      setOverLimit(false);
      everyone.reset();
    },
  };
}

interface ChooseEveryoneProps {
  everyone: ReturnType<typeof useChooseEveryone>;
  total: number;
  disabled: boolean;
}

export function ChooseEveryone({ everyone, total, disabled }: ChooseEveryoneProps) {
  const { t } = useTranslation("shift-assignments");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        intent="action"
        size="sm"
        isLoading={everyone.pending}
        disabled={disabled}
        onClick={() => everyone.choose(total)}
      >
        {t("many.chooseAll", { total: total.toLocaleString("en-US") })}
      </Button>
      {(everyone.overLimit || everyone.failed) && (
        <p role="alert" className="text-xs">
          {t(everyone.overLimit ? "many.limit" : "list.failed")}
        </p>
      )}
    </div>
  );
}

import { CircleAlert, CircleCheck } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";

import { type BulkOutcome, fixable, type RefusedPerson } from "../model/bulk";
import type { Selection } from "../model/selection";
import { RefusedList } from "./bulk-summary";
import { PanelShell } from "./panel-shell";

export interface BulkResult extends BulkOutcome {
  shift: string;
  /** Those sent, as they were then. */
  people: Selection;
}

interface BulkResultPanelProps {
  result: BulkResult;
  onFix: (refused: RefusedPerson[]) => void;
  onClose: () => void;
}

/** What was saved and who was not, until it is closed. */
export function BulkResultPanel({ result, onFix, onClose }: BulkResultPanelProps) {
  const { t } = useTranslation("shift-assignments");
  const { assigned, unchanged, notAssigned, people, shift } = result;
  const again = fixable(notAssigned);
  const ref = useRef<HTMLElement>(null);
  // Runs after the panel has taken the focus itself, so that the result is what is read.
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  const Icon = assigned.length ? CircleCheck : CircleAlert;

  return (
    <PanelShell title={t("result.title")} saving={false} onClose={onClose}>
      <section
        ref={ref}
        tabIndex={-1}
        aria-label={t("result.label")}
        className="space-y-3 text-[13px] outline-none"
      >
        <h3
          className={cn(
            "flex items-start gap-2 rounded-[var(--radius-md)] px-3 py-2 text-sm font-semibold",
            assigned.length ? "bg-[var(--color-success-soft)]" : "bg-[var(--color-warning-soft)]",
          )}
        >
          <Icon aria-hidden="true" size={16} className="mt-0.5 shrink-0" />
          {assigned.length
            ? t("result.assigned", { count: assigned.length, shift })
            : t("result.nobody", { shift })}
        </h3>
        {unchanged.length > 0 && <p>{t("result.already", { count: unchanged.length })}</p>}
        <RefusedList refused={notAssigned} people={people} saved />
        <div className="flex flex-wrap gap-2 border-t border-[var(--color-border)] pt-3">
          {again.length > 0 && <Button onClick={() => onFix(again)}>{t("result.fix")}</Button>}
          <Button intent="action" onClick={onClose}>
            {t("result.done")}
          </Button>
        </div>
      </section>
    </PanelShell>
  );
}

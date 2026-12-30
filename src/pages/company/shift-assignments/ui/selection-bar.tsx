import type { Ref } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";

interface SelectionBarProps {
  count: number;
  onClear: () => void;
  onAssign: () => void;
  assignRef: Ref<HTMLButtonElement>;
}

/** Who is ticked, in sight wherever the list is. */
export function SelectionBar({ count, onClear, onAssign, assignRef }: SelectionBarProps) {
  const { t } = useTranslation("shift-assignments");
  return (
    <section
      aria-label={t("many.chosenLabel")}
      className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 shadow-[var(--shadow-md)]"
    >
      <p role="status" className="text-sm font-semibold">
        {t("many.chosen", { count })}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button intent="utility" aria-label={t("many.clear")} onClick={onClear}>
          {t("many.clearShort")}
        </Button>
        <Button
          ref={assignRef}
          size="sm"
          aria-label={t("many.assign", { count })}
          onClick={onAssign}
        >
          {t("panel.save")}
        </Button>
      </div>
    </section>
  );
}

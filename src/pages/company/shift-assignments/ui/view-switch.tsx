import { useTranslation } from "react-i18next";

import { Button } from "@/shared/ui/button";

export function ViewSwitch({
  board,
  onChange,
}: {
  board: boolean;
  onChange: (view: "board" | undefined) => void;
}) {
  const { t } = useTranslation("shift-assignments");
  return (
    <div role="group" aria-label={t("view.label")} className="flex gap-1">
      <Button intent="action" size="sm" pressed={!board} onClick={() => onChange(undefined)}>
        {t("view.list")}
      </Button>
      <Button intent="action" size="sm" pressed={board} onClick={() => onChange("board")}>
        {t("view.board")}
      </Button>
    </div>
  );
}

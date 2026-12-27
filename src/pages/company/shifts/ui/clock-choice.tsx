import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { Button } from "@/shared/ui/button";

/** Changes only how times are shown. */
export function ClockChoice() {
  const { t } = useTranslation("organization");
  const clock = usePreferencesStore((state) => state.clock);
  const setClock = usePreferencesStore((state) => state.setClock);
  return (
    <div role="group" aria-label={t("shifts.clock.label")} className="flex gap-1">
      <Button intent="utility" pressed={clock === "24h"} onClick={() => setClock("24h")}>
        {t("shifts.clock.24h")}
      </Button>
      <Button intent="utility" pressed={clock === "12h"} onClick={() => setClock("12h")}>
        {t("shifts.clock.12h")}
      </Button>
    </div>
  );
}

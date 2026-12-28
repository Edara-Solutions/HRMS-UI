import { useTranslation } from "react-i18next";

import { InfoTip } from "@/shared/ui/info-tip";

interface AboutProps {
  topic:
    | "usualHours"
    | "when"
    | "dayHours"
    | "nightHours"
    | "rest"
    | "secondPeriod"
    | "workingDays"
    | "remote"
    | "holidays"
    | "repeats"
    | "rotation";
  name: string;
}

/** The info icon that explains one part of a Shift. */
export function About({ topic, name }: AboutProps) {
  const { t } = useTranslation("organization");
  return (
    <InfoTip label={t("shifts.info.about", { topic: name })}>{t(`shifts.info.${topic}`)}</InfoTip>
  );
}

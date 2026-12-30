import { useTranslation } from "react-i18next";

import { useShiftWords } from "@/features/company-shifts";

import type { firstClash, newShortRests } from "../model/hours-effect";
import { MINIMUM_REST_HOURS } from "../model/rest";

/** What can be advised, by which of the two days is being typed. */
const advice = { start: "clash", night: "clashAfter", neither: "clashElsewhere" } as const;

/** What is said of two days that meet where the hours change. */
export function useMeetingWords() {
  const { t } = useTranslation("organization");
  const words = useShiftWords();
  const named = ({ eve, date }: { eve: string; date: string }) => ({
    eve: words.date(eve, true),
    date: words.date(date, true),
  });
  return {
    /** A refused night: both days and the earliest start, or else what to do in general. */
    clash(found: ReturnType<typeof firstClash>) {
      if (!found) {
        return t("shifts.boundary.unknown");
      }
      return t(`shifts.boundary.${advice[found.typed ?? "neither"]}`, {
        ...named(found),
        end: words.time(found.end),
        start: words.time(found.start),
      });
    },
    shortRest(found: ReturnType<typeof newShortRests>[number]) {
      const rest = found.rest
        ? t("shifts.boundary.rest", { ...named(found), rest: words.duration(found.rest) })
        : t("shifts.boundary.noRest", named(found));
      const least = words.duration(MINIMUM_REST_HOURS * 60);
      return `${rest} ${t("shifts.rest.usual", { least })}`;
    },
  };
}

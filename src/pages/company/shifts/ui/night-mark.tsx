import { Moon } from "lucide-react";

import { isNight, type ShiftDay } from "@/features/company-shifts";

/** A moon beside a night's hours. The words beside it already say so. */
export function NightMark({ day }: { day: ShiftDay }) {
  if (!isNight(day)) return null;
  return (
    <Moon
      aria-hidden="true"
      size={12}
      className="me-1.5 inline-block align-[-1px] text-[var(--color-primary)]"
    />
  );
}

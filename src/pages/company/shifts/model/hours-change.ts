import type { ChangeDates, ShiftDay } from "@/features/company-shifts";

/** A change of hours as it is sent. */
export interface HoursChange extends ChangeDates {
  days: ShiftDay[];
  worksOnHolidays: boolean;
}

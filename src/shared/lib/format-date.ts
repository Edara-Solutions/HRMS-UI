import type { SupportedLocale } from "@/shared/i18n";

const longDateOptions: Intl.DateTimeFormatOptions = {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
};

/** One reusable long-date formatter per supported locale (BCP-47 tags). */
const longDateFormatters: Record<SupportedLocale, Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat("en-GB", longDateOptions),
  ar: new Intl.DateTimeFormat("ar-SA", longDateOptions),
};

/**
 * Today's date as a long, human-readable string — e.g. "Friday, 22 May 2026"
 * (en) or its Arabic equivalent. Locale-aware so the dashboard header never
 * shows a stale, hardcoded date.
 */
export function formatTodayLong(locale: SupportedLocale, date: Date = new Date()): string {
  return longDateFormatters[locale].format(date);
}

const calendarDateFormatters: Record<SupportedLocale, Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }),
  ar: new Intl.DateTimeFormat("ar-SA", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }),
};

/**
 * A calendar date (`YYYY-MM-DD`, no time of day) such as a hire date — e.g. "1 Sept 2025". Read as
 * UTC so the day never shifts with the viewer's timezone.
 */
export function formatCalendarDate(value: string, locale: SupportedLocale): string {
  return calendarDateFormatters[locale].format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}

/** Today as a calendar date (`YYYY-MM-DD`) in the viewer's own timezone. */
export function todayCalendarDate(date: Date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

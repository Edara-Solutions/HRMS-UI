import type { SupportedLocale } from "@/shared/i18n";

/** Gregorian with Western digits in both languages, as the calendar itself is. */
const tags: Record<SupportedLocale, string> = { en: "en-GB", ar: "ar-SA-u-ca-gregory-nu-latn" };
const made = new Map<string, Intl.DateTimeFormat>();

function formatter(locale: SupportedLocale, options: Intl.DateTimeFormatOptions) {
  const key = `${locale}${JSON.stringify(options)}`;
  const known =
    made.get(key) ?? new Intl.DateTimeFormat(tags[locale], { ...options, timeZone: "UTC" });
  made.set(key, known);
  return known;
}

const at = (date: string) => new Date(`${date}T00:00:00Z`);

export const monthName = (year: number, month: number, locale: SupportedLocale) =>
  formatter(locale, { month: "long" }).format(new Date(Date.UTC(year, month, 1)));

/** Sunday first. */
export const weekdayInitials = (locale: SupportedLocale) =>
  Array.from({ length: 7 }, (_, day) =>
    formatter(locale, { weekday: "narrow" }).format(new Date(Date.UTC(2023, 0, 1 + day))),
  );

export const fullDate = (date: string, locale: SupportedLocale) =>
  formatter(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(
    at(date),
  );

export const weekdayDate = (date: string, locale: SupportedLocale) =>
  formatter(locale, { weekday: "short", day: "numeric", month: "short" })
    .format(at(date))
    .replace(",", "");

export const shortDate = (date: string, locale: SupportedLocale) =>
  formatter(locale, { day: "numeric", month: "short" }).format(at(date));

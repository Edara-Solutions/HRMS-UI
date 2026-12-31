import { addDays } from "./calendar";

/** The Umm al-Qura calendar as the browser has it. */
const hijri = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", {
  timeZone: "UTC",
  day: "numeric",
  month: "numeric",
});

const islamicDay = (date: string) => hijri.format(new Date(`${date}T00:00:00Z`));

/**
 * The dates of a year on the same Islamic day and month as `date`: usually one, two where the
 * shorter lunar year brings it round again, none where that month has no thirtieth day.
 */
export function islamicDates(date: string, year: number): string[] {
  const wanted = islamicDay(date);
  const found: string[] = [];
  for (let day = `${year}-01-01`; day.startsWith(`${year}-`); day = addDays(day, 1))
    if (islamicDay(day) === wanted) found.push(day);
  return found;
}

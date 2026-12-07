import { usePreferencesStore } from "@/shared/config";
import type { SupportedLocale } from "@/shared/i18n";

interface FormatInstantOptions {
  now?: Date;
  /** The zone to read the clock in; defaults to the signed-in person's display timezone. */
  timeZone?: string;
}

const localeTags: Record<SupportedLocale, string> = {
  en: "en-GB",
  ar: "ar-SA-u-ca-gregory",
};

const relativeLabels: Record<
  SupportedLocale,
  { today: string; yesterday: string; justNow: string; unknownTime: string }
> = {
  en: { today: "Today", yesterday: "Yesterday", justNow: "just now", unknownTime: "Unknown time" },
  ar: { today: "اليوم", yesterday: "أمس", justNow: "الآن", unknownTime: "وقت غير معروف" },
};

/**
 * Instants are stored in UTC and shown on the viewer's clock: their display timezone, which the
 * portal shell publishes once the identity is known. Before that, the browser's zone stands in.
 */
function viewerTimeZone(timeZone?: string): string | undefined {
  return timeZone ?? usePreferencesStore.getState().displayTimeZone;
}

/** The calendar day an instant falls on in a zone, as `YYYY-MM-DD`. */
function dayIn(date: Date, timeZone: string | undefined): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** The calendar day before `day`. */
function dayBefore(day: string): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

function formatClock(
  date: Date,
  locale: SupportedLocale,
  timeZone: string | undefined,
  includeSeconds: boolean,
): string {
  const value = new Intl.DateTimeFormat(localeTags[locale], {
    hour: "numeric",
    minute: "2-digit",
    second: includeSeconds ? "2-digit" : undefined,
    hour12: true,
    timeZone,
  }).format(date);

  return value.replace(/\b(AM|PM)\b/g, (period) => period.toLowerCase());
}

function formatCalendarDate(
  date: Date,
  locale: SupportedLocale,
  timeZone: string | undefined,
  includeYear: boolean,
): string {
  return new Intl.DateTimeFormat(localeTags[locale], {
    day: "numeric",
    month: "short",
    year: includeYear ? "numeric" : undefined,
    timeZone,
  }).format(date);
}

function parseInstant(value: string): Date | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatInstant(
  value: string,
  locale: SupportedLocale,
  options: FormatInstantOptions = {},
): string {
  const date = parseInstant(value);
  if (!date) return relativeLabels[locale].unknownTime;

  const now = options.now ?? new Date();
  if (Math.abs(now.getTime() - date.getTime()) < 60_000) return relativeLabels[locale].justNow;

  const timeZone = viewerTimeZone(options.timeZone);
  const day = dayIn(date, timeZone);
  const today = dayIn(now, timeZone);
  const clock = formatClock(date, locale, timeZone, false);
  if (day === today) return `${relativeLabels[locale].today}, ${clock}`;
  if (day === dayBefore(today)) return `${relativeLabels[locale].yesterday}, ${clock}`;

  const includeYear = day.slice(0, 4) !== today.slice(0, 4);
  return `${formatCalendarDate(date, locale, timeZone, includeYear)}, ${clock}`;
}

export function formatFullInstant(
  value: string,
  locale: SupportedLocale,
  timeZone?: string,
): string {
  const date = parseInstant(value);
  if (!date) return relativeLabels[locale].unknownTime;

  const zone = viewerTimeZone(timeZone);
  const datePart = formatCalendarDate(date, locale, zone, true);
  const timePart = new Intl.DateTimeFormat(localeTags[locale], {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    timeZoneName: "long",
    timeZone: zone,
  })
    .format(date)
    .replace(/\b(AM|PM)\b/g, (period) => period.toLowerCase());

  return `${datePart}, ${timePart}`;
}

/** Below this the gap between two instants is clock noise rather than a fact about the recording. */
const elapsedFloorMilliseconds = 1_000;

const elapsedUnits: readonly {
  unit: "day" | "hour" | "minute" | "second";
  milliseconds: number;
}[] = [
  { unit: "day", milliseconds: 86_400_000 },
  { unit: "hour", milliseconds: 3_600_000 },
  { unit: "minute", milliseconds: 60_000 },
  { unit: "second", milliseconds: 1_000 },
];

/**
 * How long `later` came after `earlier`, in the largest unit that still counts whole — "4
 * seconds", "2 days". `null` means there is nothing worth saying: the gap is under a second,
 * runs backwards, or one of the two instants is unreadable.
 */
export function formatElapsed(
  earlier: string,
  later: string,
  locale: SupportedLocale,
): string | null {
  const from = parseInstant(earlier);
  const to = parseInstant(later);
  if (!from || !to) return null;

  const elapsed = to.getTime() - from.getTime();
  if (elapsed < elapsedFloorMilliseconds) return null;

  // The floor above is the smallest unit's own size, so some scale always matches.
  const scale = elapsedUnits.find(({ milliseconds }) => elapsed >= milliseconds);
  if (!scale) return null;

  return new Intl.NumberFormat(localeTags[locale], {
    style: "unit",
    unit: scale.unit,
    unitDisplay: "long",
  }).format(Math.floor(elapsed / scale.milliseconds));
}

import {
  ArrowRightLeft,
  Bell,
  Building2,
  CalendarClock,
  CalendarRange,
  CalendarX,
  ClipboardCheck,
  CreditCard,
  Home,
  KeyRound,
  type LucideIcon,
  Megaphone,
  ShieldCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { z } from "zod";

import type { NotificationTier } from "./notification-tier";

/**
 * Frontend mirror of the backend Notification Type catalog. The backend ships keys, versions and
 * typed params; everything a row shows — tone, icon, copy, click-through — is decided here, so no
 * prose ever crosses the wire. A type belongs to the audience its key is prefixed with.
 */

export type NotificationImportance = "high" | "normal";

/** Semantic status colour for the row tile. */
export type NotificationTone = "info" | "success" | "warning";

/** The verified routes a row may navigate to; one member per click-through in the catalog. */
export type NotificationRoute =
  | {
      readonly to:
        | "/platform/leads"
        | "/platform/access-requests"
        | "/company/dashboard"
        | "/company/me/profile";
    }
  | {
      readonly to: "/company/me/schedule";
      readonly search: { day?: string; holidaysOf?: number };
    }
  | { readonly to: "/company/me/team-schedule"; readonly search: { day?: string } }
  | { readonly to: "/platform/conversion-requests/$publicId"; readonly publicId: string };

export interface NotificationSubject {
  readonly type: string;
  readonly publicId: string;
}

const holidayNameParams = {
  holidayName: z.string(),
  holidaySecondName: z.string().nullish(),
  holidayNameLanguage: z.enum(["en", "ar"]).nullish(),
};

/** The first day a notice names, if it names one that reads as a date. */
function firstDay(params: Readonly<Record<string, unknown>>): { day?: string } {
  const day = z
    .string()
    .date()
    .safeParse(params.startsOn ?? params.date);
  return day.success ? { day: day.data } : {};
}

const mySchedule = (
  _: NotificationSubject | null,
  params: Readonly<Record<string, unknown>>,
): NotificationRoute => ({ to: "/company/me/schedule", search: firstDay(params) });

const teamSchedule = (
  _: NotificationSubject | null,
  params: Readonly<Record<string, unknown>>,
): NotificationRoute => ({ to: "/company/me/team-schedule", search: firstDay(params) });

/** A year of Holidays names no day, so the schedule looks for the first it can read. */
const yearOfHolidays = (
  _: NotificationSubject | null,
  params: Readonly<Record<string, unknown>>,
): NotificationRoute => {
  const year = z.number().int().safeParse(params.year);
  return {
    to: "/company/me/schedule",
    search: year.success ? { holidaysOf: year.data } : {},
  };
};

/** A Shift as a notice names it; notices sent before second names carry only `shiftName`. */
const shiftNameParams = {
  shiftName: z.string(),
  shiftSecondName: z.string().nullish(),
  shiftNameLanguage: z.enum(["en", "ar"]).nullish(),
};

export interface NotificationTypeEntry {
  readonly importance: NotificationImportance;
  readonly tone: NotificationTone;
  readonly icon: LucideIcon;
  /** Copy key declared by the backend catalog; `.title` and `.body` hang off it. */
  readonly copyKey: string;
  readonly paramsSchema: z.ZodType<Record<string, unknown>>;
  /**
   * Params holding a closed backend enum. Their values are localized through
   * `values.<param>.<value>` before interpolation, so Arabic copy never shows an English literal.
   */
  readonly enumParams?: readonly string[];
  /** Params holding a calendar date (`YYYY-MM-DD`), shown in the reader's locale. */
  readonly dateParams?: readonly string[];
  /**
   * The params holding the first and last day of a period. When both are the same day, the
   * copy's `oneDay` wording shows it once.
   */
  readonly periodParams?: readonly [string, string];
  /** `null` marks an informational type — the row renders without a navigation affordance. */
  readonly route:
    | ((
        subject: NotificationSubject | null,
        params: Readonly<Record<string, unknown>>,
      ) => NotificationRoute | null)
    | null;
}

/** The only catalog version this mirror renders; a newer version falls back to neutral copy. */
const SUPPORTED_VERSION = 1;

const noParams = z.object({}).passthrough();

const authoredMessageSchema = z.object({ title: z.string(), body: z.string() });

/**
 * An Announcement carries the publisher's authored prose in its params. The publisher requires
 * both locales; treating `ar` as optional here is the en fallback the panel promises.
 */
export const announcementParamsSchema = z.object({
  announcementPublicId: z.string().min(1),
  message: z.object({ en: authoredMessageSchema, ar: authoredMessageSchema.optional() }),
});

export const ANNOUNCEMENT_TYPE_KEYS: ReadonlySet<string> = new Set([
  "platform.announcement",
  "company.announcement",
]);

function catalogEntry(
  typeKey: string,
  definition: Omit<NotificationTypeEntry, "copyKey" | "paramsSchema"> &
    Partial<Pick<NotificationTypeEntry, "paramsSchema">>,
): [string, NotificationTypeEntry] {
  return [
    typeKey,
    {
      ...definition,
      copyKey: `notifications.${typeKey}`,
      paramsSchema: definition.paramsSchema ?? noParams,
    },
  ];
}

export const NOTIFICATION_CATALOG: ReadonlyMap<string, NotificationTypeEntry> = new Map([
  catalogEntry("platform.lead-created", {
    importance: "high",
    tone: "info",
    icon: UserPlus,
    route: () => ({ to: "/platform/leads" }),
  }),
  catalogEntry("platform.conversion-requested", {
    importance: "high",
    tone: "warning",
    icon: ArrowRightLeft,
    route: (subject) =>
      subject
        ? { to: "/platform/conversion-requests/$publicId", publicId: subject.publicId }
        : null,
  }),
  catalogEntry("platform.access-requested", {
    importance: "high",
    tone: "warning",
    icon: KeyRound,
    paramsSchema: z.object({
      requesterName: z.string(),
      companyName: z.string(),
      scope: z.enum(["READ", "CHANGE"]),
      minutes: z.number(),
    }),
    enumParams: ["scope"],
    route: () => ({ to: "/platform/access-requests" }),
  }),
  catalogEntry("platform.access-decided", {
    importance: "high",
    tone: "info",
    icon: KeyRound,
    paramsSchema: z.object({
      decision: z.enum(["approved", "rejected"]),
      companyName: z.string(),
      deciderName: z.string(),
      scope: z.enum(["READ", "CHANGE"]),
      minutes: z.number(),
    }),
    enumParams: ["decision", "scope"],
    route: () => ({ to: "/platform/access-requests" }),
  }),
  catalogEntry("platform.access-request-lapsed", {
    importance: "normal",
    tone: "info",
    icon: KeyRound,
    paramsSchema: z.object({ companyName: z.string() }),
    route: () => ({ to: "/platform/access-requests" }),
  }),
  catalogEntry("platform.access-session-ending", {
    importance: "high",
    tone: "warning",
    icon: KeyRound,
    paramsSchema: z.object({ companyName: z.string(), endsAt: z.string() }),
    route: () => ({ to: "/platform/access-requests" }),
  }),
  catalogEntry("platform.access-session-ended", {
    importance: "high",
    tone: "warning",
    icon: KeyRound,
    paramsSchema: z.object({
      cause: z.enum(["EXPIRED", "ENDED_BY_APPROVER"]),
      companyName: z.string(),
      endedByName: z.string(),
      note: z.string(),
    }),
    enumParams: ["cause"],
    route: () => ({ to: "/platform/access-requests" }),
  }),
  catalogEntry("platform.announcement", {
    importance: "normal",
    tone: "info",
    icon: Megaphone,
    paramsSchema: announcementParamsSchema,
    route: null,
  }),
  catalogEntry("company.subscription-changed", {
    importance: "high",
    tone: "warning",
    icon: CreditCard,
    paramsSchema: z.object({ planName: z.string(), status: z.string() }),
    route: () => ({ to: "/company/dashboard" }),
  }),
  catalogEntry("company.home-address-changed", {
    importance: "normal",
    tone: "info",
    icon: Home,
    // The address itself is never part of a notice.
    route: () => ({ to: "/company/me/profile" }),
  }),
  catalogEntry("company.role-assigned", {
    importance: "high",
    tone: "success",
    icon: ShieldCheck,
    paramsSchema: z.object({ roleName: z.string() }),
    route: () => ({ to: "/company/me/profile" }),
  }),
  catalogEntry("company.assignment-changed", {
    importance: "normal",
    tone: "info",
    icon: ArrowRightLeft,
    paramsSchema: z.object({ effectiveFrom: z.string() }),
    dateParams: ["effectiveFrom"],
    route: () => ({ to: "/company/me/profile" }),
  }),
  catalogEntry("company.report-assigned", {
    importance: "normal",
    tone: "info",
    icon: UserPlus,
    paramsSchema: z.object({ effectiveFrom: z.string() }),
    dateParams: ["effectiveFrom"],
    route: null,
  }),
  catalogEntry("company.report-removed", {
    importance: "normal",
    tone: "info",
    icon: Users,
    paramsSchema: z.object({ effectiveFrom: z.string() }),
    dateParams: ["effectiveFrom"],
    route: null,
  }),
  catalogEntry("company.employment-started", {
    importance: "normal",
    tone: "success",
    icon: UserPlus,
    paramsSchema: z.object({ date: z.string() }),
    dateParams: ["date"],
    route: null,
  }),
  catalogEntry("company.employment-ended", {
    importance: "normal",
    tone: "info",
    icon: Users,
    paramsSchema: z.object({ date: z.string() }),
    dateParams: ["date"],
    route: null,
  }),
  catalogEntry("company.user-joined", {
    importance: "normal",
    tone: "success",
    icon: Users,
    route: null,
  }),
  catalogEntry("company.activated", {
    importance: "normal",
    tone: "success",
    icon: Building2,
    route: null,
  }),
  catalogEntry("company.conversion-decided", {
    importance: "normal",
    tone: "info",
    icon: ClipboardCheck,
    paramsSchema: z.object({ decision: z.enum(["approved", "rejected"]) }),
    enumParams: ["decision"],
    route: null,
  }),
  catalogEntry("company.support-access-opened", {
    importance: "high",
    tone: "warning",
    icon: KeyRound,
    paramsSchema: z.object({ scope: z.enum(["READ", "CHANGE"]), expiresAt: z.string() }),
    enumParams: ["scope"],
    route: null,
  }),
  catalogEntry("company.shift-assigned", {
    importance: "normal",
    tone: "info",
    icon: CalendarClock,
    paramsSchema: z.object({ ...shiftNameParams, date: z.string() }),
    dateParams: ["date"],
    route: mySchedule,
  }),
  catalogEntry("company.holiday-added", {
    importance: "normal",
    tone: "info",
    icon: CalendarRange,
    paramsSchema: z.object({ ...holidayNameParams, startsOn: z.string(), endsOn: z.string() }),
    dateParams: ["startsOn", "endsOn"],
    periodParams: ["startsOn", "endsOn"],
    route: mySchedule,
  }),
  catalogEntry("company.holidays-added", {
    importance: "normal",
    tone: "info",
    icon: CalendarRange,
    paramsSchema: z.object({ year: z.number().int() }),
    route: yearOfHolidays,
  }),
  catalogEntry("company.holiday-moved", {
    importance: "normal",
    tone: "info",
    icon: CalendarClock,
    paramsSchema: z.object({ ...holidayNameParams, startsOn: z.string(), endsOn: z.string() }),
    dateParams: ["startsOn", "endsOn"],
    periodParams: ["startsOn", "endsOn"],
    route: mySchedule,
  }),
  catalogEntry("company.holiday-cancelled", {
    importance: "normal",
    tone: "info",
    icon: CalendarClock,
    paramsSchema: z.object({ ...holidayNameParams, startsOn: z.string() }),
    dateParams: ["startsOn"],
    route: mySchedule,
  }),
  catalogEntry("company.shift-temporary", {
    importance: "normal",
    tone: "info",
    icon: CalendarRange,
    paramsSchema: z.object({ ...shiftNameParams, startsOn: z.string(), endsOn: z.string() }),
    dateParams: ["startsOn", "endsOn"],
    periodParams: ["startsOn", "endsOn"],
    route: mySchedule,
  }),
  catalogEntry("company.shift-change-cancelled", {
    importance: "normal",
    tone: "info",
    icon: CalendarX,
    paramsSchema: z.object({ date: z.string() }),
    dateParams: ["date"],
    route: mySchedule,
  }),
  catalogEntry("company.shift-hours-changed", {
    importance: "normal",
    tone: "info",
    icon: CalendarClock,
    paramsSchema: z.object({ ...shiftNameParams, date: z.string() }),
    dateParams: ["date"],
    route: mySchedule,
  }),
  catalogEntry("company.day-changed", {
    importance: "normal",
    tone: "info",
    icon: CalendarClock,
    paramsSchema: z.object({ date: z.string() }),
    dateParams: ["date"],
    route: mySchedule,
  }),
  catalogEntry("company.report-day-changed", {
    importance: "normal",
    tone: "info",
    icon: CalendarClock,
    paramsSchema: z.object({ date: z.string() }),
    dateParams: ["date"],
    route: teamSchedule,
  }),
  catalogEntry("company.report-schedule-changed", {
    importance: "normal",
    tone: "info",
    icon: CalendarClock,
    paramsSchema: z.object({ date: z.string() }),
    dateParams: ["date"],
    route: teamSchedule,
  }),
  catalogEntry("company.reports-schedules-changed", {
    importance: "normal",
    tone: "info",
    icon: CalendarClock,
    paramsSchema: z.object({ date: z.string(), count: z.number() }),
    dateParams: ["date"],
    route: teamSchedule,
  }),
  catalogEntry("company.schedule-corrected", {
    importance: "normal",
    tone: "info",
    icon: CalendarClock,
    // No last day when every day after the first was changed too.
    paramsSchema: z.object({ startsOn: z.string(), endsOn: z.string().nullable() }),
    dateParams: ["startsOn", "endsOn"],
    periodParams: ["startsOn", "endsOn"],
    route: mySchedule,
  }),
  catalogEntry("company.reports-schedules-corrected", {
    importance: "normal",
    tone: "info",
    icon: CalendarClock,
    paramsSchema: z.object({ date: z.string(), count: z.number() }),
    dateParams: ["date"],
    route: teamSchedule,
  }),
  catalogEntry("company.announcement", {
    importance: "normal",
    tone: "info",
    icon: Megaphone,
    paramsSchema: announcementParamsSchema,
    route: null,
  }),
]);

/**
 * What a row shows when this audience's mirror does not know its type or version: neutral copy,
 * no navigation, never a toast, and never the raw key, params or payload.
 */
export const NEUTRAL_NOTIFICATION: NotificationTypeEntry = {
  importance: "normal",
  tone: "info",
  icon: Bell,
  copyKey: "notifications.unknown",
  paramsSchema: noParams,
  route: null,
};

interface CatalogLookup {
  readonly typeKey: string;
  readonly typeVersion?: number;
}

/** The audience's own entry for a known type and version, or `null` when it must fall back. */
export function knownNotificationEntry(
  tier: NotificationTier | null,
  { typeKey, typeVersion = SUPPORTED_VERSION }: CatalogLookup,
): NotificationTypeEntry | null {
  if (!tier || !typeKey.startsWith(`${tier}.`) || typeVersion !== SUPPORTED_VERSION) return null;
  return NOTIFICATION_CATALOG.get(typeKey) ?? null;
}

/** The entry a row renders: the audience's own, or the neutral fallback — never another tier's. */
export function resolveNotificationEntry(
  tier: NotificationTier | null,
  lookup: CatalogLookup,
): NotificationTypeEntry {
  return knownNotificationEntry(tier, lookup) ?? NEUTRAL_NOTIFICATION;
}

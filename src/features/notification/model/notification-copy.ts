import type { TFunction } from "i18next";

import { entryName, type SupportedLocale } from "@/shared/i18n";
import { formatCalendarDate } from "@/shared/lib/format-date";

import {
  ANNOUNCEMENT_TYPE_KEYS,
  announcementParamsSchema,
  knownNotificationEntry,
  NEUTRAL_NOTIFICATION,
  type NotificationTypeEntry,
} from "./notification-catalog";
import type { NotificationTier } from "./notification-tier";

export interface NotificationCopy {
  readonly title: string;
  readonly body: string;
}

interface CopySource {
  readonly typeKey: string;
  readonly typeVersion?: number;
  readonly params: Record<string, unknown>;
}

/** Every row renders: a type or version the audience mirror does not know gets neutral copy. */
export function resolveNotificationCopy(
  tier: NotificationTier | null,
  source: CopySource,
  t: TFunction,
  locale: SupportedLocale,
): NotificationCopy {
  const entry = knownNotificationEntry(tier, source);

  if (!entry) {
    return neutralCopy(t);
  }

  if (ANNOUNCEMENT_TYPE_KEYS.has(source.typeKey)) {
    const authored = announcementParamsSchema.safeParse(source.params);

    if (authored.success) {
      const { message } = authored.data;
      return message[locale] ?? message.en;
    }
  }

  const params = readParams(entry, source.params);
  const values = {
    ...localizeEntryName(
      localizeEntryName(
        localizeDateParams(entry, localizeEnumParams(entry, params, t), locale),
        "shift",
        locale,
      ),
      "holiday",
      locale,
    ),
    ...periodContext(entry, params),
  };

  return {
    title: t(`${entry.copyKey}.title`, values),
    body: t(`${entry.copyKey}.body`, values),
  };
}

function neutralCopy(t: TFunction): NotificationCopy {
  return {
    title: t(`${NEUTRAL_NOTIFICATION.copyKey}.title`),
    body: t(`${NEUTRAL_NOTIFICATION.copyKey}.body`),
  };
}

/** A param shape we cannot read must not take the panel down — the copy renders uninterpolated. */
function readParams(entry: NotificationTypeEntry, raw: Record<string, unknown>) {
  const parsed = entry.paramsSchema.safeParse(raw);
  return parsed.success ? parsed.data : {};
}

/** A Shift or Holiday with both names is shown by the reader's own one. */
function localizeEntryName(
  params: Record<string, unknown>,
  of: "shift" | "holiday",
  locale: SupportedLocale,
) {
  const name = params[`${of}Name`];
  const secondName = params[`${of}SecondName`];
  const nameLanguage = params[`${of}NameLanguage`];
  if (typeof name !== "string" || typeof secondName !== "string") return params;
  if (nameLanguage !== "en" && nameLanguage !== "ar") return params;
  return { ...params, [`${of}Name`]: entryName({ name, nameLanguage, secondName }, locale) };
}

/** Selects the one-day wording of a period that starts and ends on the same day. */
function periodContext(entry: NotificationTypeEntry, params: Record<string, unknown>) {
  if (!entry.periodParams) return {};
  const [first, last] = entry.periodParams;
  if (params[last] === null) return { context: "open" };
  return typeof params[first] === "string" && params[first] === params[last]
    ? { context: "oneDay" }
    : {};
}

/** Calendar-date params (`YYYY-MM-DD`) read in the reader's locale; they have no time or zone. */
function localizeDateParams(
  entry: NotificationTypeEntry,
  params: Record<string, unknown>,
  locale: SupportedLocale,
): Record<string, unknown> {
  if (!entry.dateParams) return params;
  const localized: Record<string, unknown> = { ...params };
  for (const name of entry.dateParams) {
    const value = localized[name];
    if (typeof value === "string") localized[name] = formatCalendarDate(value, locale);
  }
  return localized;
}

function localizeEnumParams(
  entry: NotificationTypeEntry,
  params: Record<string, unknown>,
  t: TFunction,
): Record<string, unknown> {
  if (!entry.enumParams) {
    return params;
  }

  const localized: Record<string, unknown> = { ...params };

  for (const name of entry.enumParams) {
    const value = localized[name];

    if (typeof value === "string") {
      localized[name] = t(`values.${name}.${value}`, { defaultValue: value });
    }
  }

  return localized;
}

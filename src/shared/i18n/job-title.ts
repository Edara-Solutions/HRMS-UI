import type { SupportedLocale } from "./config";
import { entryNameIn, type EntryNames } from "./entry-name";

interface JobTitlePart {
  text: string;
  language: SupportedLocale;
}

/**
 * The Level and Job of a Job Title in the reader's word order: "Senior Accountant" in English,
 * the Job first in Arabic. Each part is in the reader's language, else in the one that exists.
 */
export function jobTitleParts(
  level: EntryNames | null,
  job: EntryNames | null,
  locale: SupportedLocale,
): JobTitlePart[] {
  const ordered = locale === "ar" ? [job, level] : [level, job];
  return ordered.flatMap((entry) => {
    if (!entry) return [];
    const text = entryNameIn(entry, locale);
    return text === null
      ? [{ text: entry.name, language: entry.nameLanguage }]
      : [{ text, language: locale }];
  });
}

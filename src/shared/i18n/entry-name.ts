import type { SupportedLocale } from "./config";

/** A catalog entry's names: `secondName` is always in the other language than `name`. */
export interface EntryNames {
  name: string;
  nameLanguage: SupportedLocale;
  secondName: string | null;
}

// Mirrors the server's ARABIC_LETTER: digits, punctuation, tatweel and combining marks don't count.
const arabicLetter =
  /[\u0620-\u063F\u0641-\u064A\u066E\u066F\u0671-\u06D3\u06D5\u06E5\u06E6\u06EE\u06EF\u06FA-\u06FC\u06FF\u0750-\u077F\u08A0-\u08C9\uFB50-\uFBB1\uFBD3-\uFD3D\uFD50-\uFD8F\uFD92-\uFDC7\uFDF0-\uFDFB\uFE80-\uFEFC]/;

export function nameLanguageOf(text: string): SupportedLocale {
  return arabicLetter.test(text) ? "ar" : "en";
}

export function otherLanguage(language: SupportedLocale): SupportedLocale {
  return language === "en" ? "ar" : "en";
}

export function entryNameIn(entry: EntryNames, language: SupportedLocale): string | null {
  return entry.nameLanguage === language ? entry.name : entry.secondName;
}

/** The name in the reader's language, else the one that exists. */
export function entryName(entry: EntryNames, locale: SupportedLocale): string {
  return entryNameIn(entry, locale) ?? entry.name;
}

export function sortByEntryName<T extends EntryNames>(
  entries: readonly T[],
  locale: SupportedLocale,
): T[] {
  const collator = new Intl.Collator(locale);
  return [...entries].sort((a, b) => collator.compare(entryName(a, locale), entryName(b, locale)));
}

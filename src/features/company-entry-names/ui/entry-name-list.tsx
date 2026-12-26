import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import {
  entryName,
  entryNameIn,
  type EntryNames,
  otherLanguage,
  type SupportedLocale,
} from "@/shared/i18n";
import { Button } from "@/shared/ui/button";
import type { DataTableColumn } from "@/shared/ui/data-table";

interface AddNameButtonProps {
  language: SupportedLocale;
  entryLabel: string;
  onClick: () => void;
}

function AddNameButton({ language, entryLabel, onClick }: AddNameButtonProps) {
  const { t } = useTranslation("organization");
  return (
    <Button
      variant="link"
      size="xs"
      leadingIcon={<Plus aria-hidden="true" size={13} />}
      aria-label={t(`names.addFor.${language}`, { name: entryLabel })}
      onClick={onClick}
    >
      {t(`names.add.${language}`)}
    </Button>
  );
}

interface EntryNameStackProps {
  entry: EntryNames;
  /** Offered for a missing name; absent when the reader may not edit. */
  onAdd?: () => void;
}

/** The shown name with the other one, or the way to add it, below. */
export function EntryNameStack({ entry, onAdd }: EntryNameStackProps) {
  const locale = usePreferencesStore((state) => state.locale);
  const shown = entryName(entry, locale);
  const shownLanguage = entryNameIn(entry, locale) === null ? entry.nameLanguage : locale;
  const other = otherLanguage(shownLanguage);
  const otherName = entryNameIn(entry, other);
  return (
    <div className="min-w-0 break-words">
      <p className="font-medium">
        <bdi lang={shownLanguage}>{shown}</bdi>
      </p>
      {otherName !== null ? (
        <p className="text-sm text-[var(--color-text-muted)]">
          <bdi lang={other}>{otherName}</bdi>
        </p>
      ) : (
        onAdd && <AddNameButton language={other} entryLabel={shown} onClick={onAdd} />
      )}
    </div>
  );
}

/** The English and Arabic columns of a catalog table, the reader's language first. */
export function useEntryNameColumns<T extends EntryNames>(
  onAdd?: (entry: T) => void,
): Array<DataTableColumn<T>> {
  const { t } = useTranslation("organization");
  const locale = usePreferencesStore((state) => state.locale);
  return [locale, otherLanguage(locale)].map((language) => ({
    id: `name-${language}`,
    header: t(`names.column.${language}`),
    cell: (entry) => {
      const name = entryNameIn(entry, language);
      if (name !== null) {
        const text = <bdi lang={language}>{name}</bdi>;
        return language === locale ? <strong>{text}</strong> : text;
      }
      if (onAdd)
        return (
          <AddNameButton
            language={language}
            entryLabel={entryName(entry, locale)}
            onClick={() => onAdd(entry)}
          />
        );
      return (
        <>
          <span aria-hidden="true">–</span>
          <span className="sr-only">{t("names.notAdded")}</span>
        </>
      );
    },
  }));
}

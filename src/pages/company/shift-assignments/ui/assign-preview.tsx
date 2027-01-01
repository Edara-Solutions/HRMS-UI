import type { UseQueryResult } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { usePreferencesStore } from "@/shared/config";
import { entryName, type EntryNames } from "@/shared/i18n";
import { PreviewFailed } from "@/widgets/schedule-day";

import {
  type AssignmentBody,
  type AssignmentPreview,
  isOnBefore,
  type ScheduledPerson,
} from "../model/assignment";
import { EffectSummary } from "./effect-summary";

interface AssignPreviewProps {
  person: ScheduledPerson;
  shift: EntryNames & { repeats: string };
  body: AssignmentBody;
  preview: UseQueryResult<AssignmentPreview>;
  held: boolean;
}

/** What will happen to one person, while it is checked and once it is known. */
export function AssignPreview({ person, shift, body, preview, held }: AssignPreviewProps) {
  const { t } = useTranslation("shift-assignments");
  const locale = usePreferencesStore((state) => state.locale);

  function said() {
    if (preview.isFetching || preview.isPending)
      return <p className="text-[var(--color-text-muted)]">{t("panel.checking")}</p>;
    if (preview.isError)
      return <PreviewFailed error={preview.error} onRetry={() => void preview.refetch()} />;
    const rotation =
      shift.repeats !== "rotation"
        ? undefined
        : isOnBefore(person, preview.data, body)
          ? "again"
          : "new";
    return (
      <EffectSummary
        name={person.name}
        shift={entryName(shift, locale)}
        body={body}
        preview={preview.data}
        held={held}
        rotation={rotation}
      />
    );
  }

  return (
    <section
      aria-label={t("panel.what")}
      aria-live="polite"
      className="min-h-16 space-y-1.5 text-[13px]"
    >
      {said()}
    </section>
  );
}

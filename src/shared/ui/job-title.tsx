import { Fragment } from "react";

import { usePreferencesStore } from "@/shared/config";
import { type EntryNames, jobTitleParts } from "@/shared/i18n";
import { Badge } from "@/shared/ui/badge";

type TitleEntry = EntryNames & { deleted?: boolean };

interface JobTitleProps {
  level: TitleEntry | null;
  job: TitleEntry | null;
  /** Marks a title holding a deleted entry, once, after the whole title. */
  deletedLabel?: string;
}

/** A Job Title; renders nothing when there is neither Level nor Job. */
export function JobTitle({ level, job, deletedLabel }: JobTitleProps) {
  const locale = usePreferencesStore((state) => state.locale);
  const parts = jobTitleParts(level, job, locale);
  if (parts.length === 0) return null;
  return (
    <span>
      {parts.map((part, index) => (
        <Fragment key={`${index}-${part.text}`}>
          {index > 0 && " "}
          <bdi lang={part.language}>{part.text}</bdi>
        </Fragment>
      ))}
      {deletedLabel && (level?.deleted || job?.deleted) && (
        <Badge className="ms-2">{deletedLabel}</Badge>
      )}
    </span>
  );
}

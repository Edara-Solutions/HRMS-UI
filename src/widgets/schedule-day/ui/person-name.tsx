import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { Avatar } from "@/shared/ui/avatar";

import type { SchedulePerson } from "../model/day";

interface PersonNameProps {
  person: SchedulePerson;
  /** A table row keeps one line each; a narrow list shows the whole name. */
  wrap?: boolean;
  /** Name the Branch beside the Department, where many Branches are listed. */
  branch?: boolean;
}

export function PersonName({ person, wrap, branch }: PersonNameProps) {
  const line = cn("block", wrap ? "break-words" : "truncate");
  const locale = usePreferencesStore((state) => state.locale);
  const under = [person.department, branch ? person.branch : null]
    .flatMap((entry) => (entry ? [entryName(entry, locale)] : []))
    .join(locale === "ar" ? "، " : ", ");
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Avatar size="sm" alt={person.name} className="rounded-full" />
      <span className="min-w-0">
        <span className={cn(line, "text-sm font-medium")}>{person.name}</span>
        {under && (
          <span className={cn(line, "text-xs font-normal text-[var(--color-text-muted)]")}>
            {under}
          </span>
        )}
      </span>
    </span>
  );
}

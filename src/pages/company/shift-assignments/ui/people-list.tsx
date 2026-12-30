import { useRef } from "react";
import { useTranslation } from "react-i18next";

import { useShiftWords } from "@/features/company-shifts";
import { usePreferencesStore } from "@/shared/config";
import { entryName } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { DataTable } from "@/shared/ui/data-table";

import { isHiredLater, type ScheduledPerson } from "../model/assignment";
import { CurrentWork } from "./current-work";
import { usePeriodShift } from "./effect-summary";

interface PeopleListProps {
  people: ScheduledPerson[];
  chosen: string | undefined;
  onChoose: (person: ScheduledPerson) => void;
  /** Those ticked, to be assigned together. */
  ticked: ReadonlyMap<string, ScheduledPerson>;
  onTick: (people: ScheduledPerson[], on: boolean) => void;
  /** No tick can be changed for now. */
  locked: boolean;
}

export function PeopleList({ people, chosen, onChoose, ticked, onTick, locked }: PeopleListProps) {
  /** Where a range chosen with Shift starts. */
  const from = useRef<string | null>(null);
  const { t } = useTranslation(["shift-assignments", "organization"]);
  const { date } = useShiftWords();
  const locale = usePreferencesStore((state) => state.locale);
  const periodShift = usePeriodShift();

  const placed = (person: ScheduledPerson) =>
    [person.branch, person.department]
      .flatMap((entry) => (entry ? [entryName(entry, locale)] : []))
      .join(t("organization:shifts.listSeparator"));

  function tick(person: ScheduledPerson, on: boolean, range: boolean) {
    const at = people.indexOf(person);
    // Only a start that is on this page can be stretched from.
    const anchor = range ? people.findIndex((item) => item.publicId === from.current) : -1;
    const start = anchor < 0 ? at : anchor;
    from.current = person.publicId;
    onTick(people.slice(Math.min(start, at), Math.max(start, at) + 1), on);
  }

  const box = (person: ScheduledPerson) => (
    <label className="-m-2 inline-flex shrink-0 cursor-pointer p-2">
      <input
        type="checkbox"
        aria-label={t("many.tick", { name: person.name })}
        checked={ticked.has(person.publicId)}
        disabled={locked}
        onChange={({ target, nativeEvent }) =>
          tick(person, target.checked, nativeEvent instanceof MouseEvent && nativeEvent.shiftKey)
        }
        className="size-4 accent-[var(--color-primary)]"
      />
    </label>
  );

  const onPage = people.filter((person) => ticked.has(person.publicId)).length;
  const all = (
    <label className="-m-2 inline-flex cursor-pointer items-center gap-2 p-2">
      <input
        type="checkbox"
        aria-label={t("many.tickPage")}
        checked={onPage === people.length}
        disabled={locked}
        ref={(input) => {
          if (input) input.indeterminate = onPage > 0 && onPage < people.length;
        }}
        onChange={({ target }) => onTick(people, target.checked)}
        className="size-4 accent-[var(--color-primary)]"
      />
    </label>
  );

  const who = (person: ScheduledPerson) => (
    <div className="min-w-0">
      <p
        className={cn(
          "text-[13px] font-semibold break-words text-[var(--color-text)]",
          chosen === person.publicId && "text-[var(--color-primary)]",
        )}
      >
        <bdi>{person.name}</bdi>
      </p>
      <span className="block text-xs text-[var(--color-text-muted)]">
        {person.employeeCode && <bdi>{person.employeeCode}</bdi>}
        {person.employeeCode && placed(person) ? " · " : null}
        {placed(person)}
      </span>
    </div>
  );

  // Its click reaches the row, which chooses.
  const assign = (person: ScheduledPerson) => (
    <Button
      intent="utility"
      data-person={person.publicId}
      aria-label={t("list.choose", { name: person.name })}
      aria-current={chosen === person.publicId || undefined}
      className="text-[var(--color-primary)] whitespace-nowrap"
    >
      {t("list.assign")}
    </Button>
  );

  function until(person: ScheduledPerson) {
    const period = person.current;
    if (!period?.shiftPublicId) return null;
    return (
      <span className="flex flex-wrap items-center gap-1.5 tabular-nums">
        {period.endsOn ? date(period.endsOn) : t("list.noEnd")}
        {person.endsSoon && <Badge variant="warn">{t("list.endsSoon")}</Badge>}
      </span>
    );
  }

  function next(person: ScheduledPerson) {
    const period = person.next;
    // For someone hired later, what comes next is the start already said.
    if (!period || isHiredLater(person)) return null;
    return t("list.nextFrom", {
      date: date(period.startsOn),
      shift: periodShift(period) ?? t("list.noSchedule"),
    });
  }

  return (
    <>
      <div className="flex items-center gap-3 border-b border-[var(--color-border)] px-4 py-2 text-xs text-[var(--color-text-muted)] xl:hidden">
        {all}
        <span aria-hidden="true">{t("many.tickPage")}</span>
      </div>
      <DataTable
        items={people}
        getRowKey={(person) => person.publicId}
        minWidth="560px"
        mobileBreakpoint="xl"
        onRowClick={onChoose}
        columns={[
          { id: "tick", header: all, cell: box, className: "w-10" },
          { id: "name", header: t("list.name"), cell: who },
          {
            id: "current",
            header: t("list.current"),
            cell: (person) => <CurrentWork person={person} />,
          },
          { id: "until", header: t("list.until"), cell: until },
          { id: "next", header: t("list.next"), cell: next },
          {
            id: "assign",
            header: <span className="sr-only">{t("list.assign")}</span>,
            cell: assign,
            align: "end",
          },
        ]}
        renderMobileItem={(person) => (
          <div className="space-y-1 p-4 text-[13px] text-[var(--color-text-muted)]">
            <div className="flex items-start gap-3">
              {box(person)}
              {who(person)}
            </div>
            <div>
              <CurrentWork person={person} />
            </div>
            {person.current?.shiftPublicId && (
              <div className="flex flex-wrap gap-1">
                <span>{t("list.until")}:</span>
                {until(person)}
              </div>
            )}
            {next(person) && (
              <p>
                {t("list.next")}: {next(person)}
              </p>
            )}
            <div className="flex justify-end">{assign(person)}</div>
          </div>
        )}
      />
    </>
  );
}

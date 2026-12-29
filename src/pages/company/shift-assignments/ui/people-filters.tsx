import { useQuery } from "@tanstack/react-query";
import { Search, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { companyBranchesQuery } from "@/features/company-branch-picker";
import { companyDepartmentsQuery } from "@/features/company-department-picker";
import { companyShiftsQuery } from "@/features/company-shifts";
import { useCompanyAccess } from "@/shared/api";
import { usePreferencesStore } from "@/shared/config";
import { entryName, type EntryNames, sortByEntryName } from "@/shared/i18n";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { SearchableSelect } from "@/shared/ui/searchable-select";

import { isFiltered, quickFilters, type ShiftAssignmentsSearch } from "../model/page-search";

/** How long typing rests before the address and the list follow it. */
const SEARCH_DELAY = 300;
const ALL = "all";

interface FilterProps {
  id: string;
  label: string;
  value: string | undefined;
  entries: ReadonlyArray<EntryNames & { publicId: string }>;
  onChange: (publicId: string | undefined) => void;
}

function Filter({ id, label, value, entries, onChange }: FilterProps) {
  const { t } = useTranslation("shift-assignments");
  const locale = usePreferencesStore((state) => state.locale);
  const [query, setQuery] = useState("");
  const options = [
    { value: ALL, label: t("all") },
    ...sortByEntryName(entries, locale).map((entry) => ({
      value: entry.publicId,
      label: entryName(entry, locale),
    })),
  ];
  const sought = query.trim().toLocaleLowerCase(locale);
  return (
    <div className="w-full space-y-1.5 sm:max-w-44 sm:min-w-0 sm:flex-1">
      <Label htmlFor={id}>{label}</Label>
      <SearchableSelect
        id={id}
        value={value ?? ALL}
        selectedLabel={options.find((option) => option.value === (value ?? ALL))?.label}
        options={options.filter((option) =>
          option.label.toLocaleLowerCase(locale).includes(sought),
        )}
        placeholder={t("all")}
        searchPlaceholder={t("filterSearch")}
        emptyText={t("filterNone")}
        onQueryChange={setQuery}
        onValueChange={(next) => onChange(next === ALL ? undefined : next)}
      />
    </div>
  );
}

/** What is typed, kept while the address catches up, and replaced when the address is changed. */
function useTypedSearch(searched: string, commit: (q: string) => void) {
  const [draft, setDraft] = useState(searched);
  const sent = useRef(searched);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The delayed write builds on the address as it is by then, not as it was when typed.
  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });
  useEffect(() => {
    if (searched === sent.current) return;
    clearTimeout(timer.current);
    sent.current = searched;
    setDraft(searched);
  }, [searched]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return {
    draft,
    clear() {
      clearTimeout(timer.current);
      sent.current = "";
      setDraft("");
    },
    type(text: string) {
      setDraft(text);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        sent.current = text.trim();
        latest.current(sent.current);
      }, SEARCH_DELAY);
    },
  };
}

interface PeopleFiltersProps {
  search: ShiftAssignmentsSearch;
  counts: { noSchedule: number; endsSoon: number } | undefined;
  total: number | undefined;
  /** Writes to the address and starts again at the first page. */
  onChange: (patch: Partial<ShiftAssignmentsSearch>, replace?: boolean) => void;
}

export function PeopleFilters({ search, counts, total, onChange }: PeopleFiltersProps) {
  const { t } = useTranslation("shift-assignments");
  const access = useCompanyAccess();
  const identity = access.user?.publicId ?? "";
  const readsBranches = access.availability("GET /api/v1/company/branches").state === "enabled";
  const readsDepartments =
    access.availability("GET /api/v1/company/departments").state === "enabled";
  const readsShifts = access.availability("GET /api/v1/company/shifts").state === "enabled";
  const branches = useQuery({ ...companyBranchesQuery(identity), enabled: readsBranches });
  const departments = useQuery({
    ...companyDepartmentsQuery(identity),
    enabled: readsDepartments,
  });
  const shifts = useQuery({ ...companyShiftsQuery(identity), enabled: readsShifts });
  const typed = useTypedSearch(search.q ?? "", (q) => onChange({ q: q || undefined }, true));

  const [shown, setShown] = useState(false);
  const active = [search.branch, search.department, search.shift].filter(Boolean).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3 sm:flex-nowrap">
        <div className="relative w-full sm:max-w-60 sm:min-w-0 sm:flex-[1.3]">
          <Search
            aria-hidden="true"
            size={14}
            className="pointer-events-none absolute start-2.5 top-2.5 text-[var(--color-text-muted)]"
          />
          <Input
            type="search"
            maxLength={100}
            className="ps-8"
            aria-label={t("search")}
            placeholder={t("search")}
            value={typed.draft}
            onChange={(event) => typed.type(event.target.value)}
          />
        </div>
        {(readsBranches || readsDepartments || readsShifts) && (
          <Button
            intent="action"
            className="w-full sm:hidden"
            leadingIcon={<SlidersHorizontal aria-hidden="true" size={14} />}
            aria-expanded={shown}
            onClick={() => setShown(!shown)}
          >
            {active ? t("filtersActive", { count: active }) : t("filters")}
          </Button>
        )}
        <div className={shown ? "contents" : "contents max-sm:hidden"}>
          {readsBranches && (
            <Filter
              id="assignments-branch"
              label={t("branch")}
              value={search.branch}
              entries={branches.data?.items ?? []}
              onChange={(branch) => onChange({ branch })}
            />
          )}
          {readsDepartments && (
            <Filter
              id="assignments-department"
              label={t("department")}
              value={search.department}
              entries={departments.data?.items ?? []}
              onChange={(department) => onChange({ department })}
            />
          )}
          {readsShifts && (
            <Filter
              id="assignments-shift"
              label={t("shift")}
              value={search.shift}
              entries={shifts.data?.items ?? []}
              onChange={(shift) => onChange({ shift })}
            />
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("onlyGroup")} className="flex flex-wrap gap-2">
          {quickFilters.map((only) => {
            const key = only === "no-schedule" ? "noSchedule" : "endsSoon";
            return (
              <Button
                key={only}
                intent="action"
                size="sm"
                pressed={search.only === only}
                onClick={() => onChange({ only: search.only === only ? undefined : only })}
              >
                {t(`only.${key}`, { count: counts?.[key] ?? 0 })}
              </Button>
            );
          })}
        </div>
        {isFiltered(search) && (
          <Button
            intent="utility"
            onClick={() => {
              typed.clear();
              onChange({
                q: undefined,
                branch: undefined,
                department: undefined,
                shift: undefined,
                only: undefined,
              });
            }}
          >
            {t("list.clear")}
          </Button>
        )}
        {total !== undefined && (
          <p role="status" className="text-xs text-[var(--color-text-muted)]">
            {t("found", { count: total })}
          </p>
        )}
      </div>
    </div>
  );
}

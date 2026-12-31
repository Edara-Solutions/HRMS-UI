import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";

import { useSendOnce } from "@/features/company-shifts";
import {
  classifyMutationFailure,
  companyOrganizationOperations,
  companyQueryKey,
  OperationRefusal,
  useCompanyMutationRecovery,
  useRecordRefusal,
} from "@/shared/api";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { Button } from "@/shared/ui/button";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { LeaveGuard } from "@/shared/ui/leave-guard";

import { addHolidays, bulkPreviewQuery, type Holiday, type HolidayBulk } from "../api/holidays";
import { holidaysOn, movedRange } from "../model/calendar";
import {
  alreadyThere,
  bodyOfEntry,
  BULK_LIMIT,
  type CopyEntry,
  draftEntries,
  entryState,
  liveBranches,
  sameDay,
  startingOn,
} from "../model/copy";
import { islamicDates } from "../model/islamic";
import { CopyEntryRow, type IslamicDates } from "./copy-entry";
import { isStacked } from "./day-cell";
import { refusalKey } from "./refusal";
import { useDayDrag } from "./use-day-drag";
import { type CalendarHoliday, YearCalendar } from "./year-calendar";

/** How long after the last edit the server is asked what adding would do. */
const PREVIEW_DELAY = 500;
const DRAFT = "copy:";

interface CopyYearProps {
  identity: string;
  year: number;
  today: string;
  stored: readonly Holiday[];
  /** Last year's, not cancelled. */
  previous: readonly Holiday[];
  onClose: () => void;
  onAdded: () => void;
}

/** The entries sent, so that a refusal by position can be put back on them. */
interface Sent {
  body: HolidayBulk;
  ids: readonly string[];
}

/** The entry's refusal by the position it was sent at. */
function faultsOf(error: unknown, ids: readonly string[]) {
  const faults = new Map<string, string>();
  if (!(error instanceof OperationRefusal)) return faults;
  for (const { index, code } of error.faultyEntries ?? []) {
    const id = ids[index];
    if (id === undefined) continue;
    const fields = error.invalidParams
      .filter((path) => path.startsWith(`/holidays/${index}/`))
      .map((path) => path.split("/")[3] ?? "");
    faults.set(id, refusalKey(code, fields) ?? "copy.refused");
  }
  return faults;
}

export function CopyYear({
  identity,
  year,
  today,
  stored,
  previous,
  onClose,
  onAdded,
}: CopyYearProps) {
  const { t } = useTranslation("holidays");
  const queryClient = useQueryClient();
  const recover = useCompanyMutationRecovery();
  const [initial] = useState(() => draftEntries(previous, year));
  const [entries, setEntries] = useState(initial);
  const [open, setOpen] = useState<string | null>(null);
  const [islamic, setIslamic] = useState<ReadonlyMap<string, IslamicDates>>(new Map());
  const [touched, setTouched] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const failureRef = useRef<HTMLParagraphElement>(null);

  const there = alreadyThere(initial, stored);
  const states = new Map(entries.map((entry) => [entry.id, entryState(entry, there, today)]));
  const included = entries.filter((entry) => entry.ticked && states.get(entry.id) === "open");
  const ids = included.map((entry) => entry.id);
  const body = { year, holidays: included.map(bodyOfEntry) };
  const sendable = included.length > 0 && included.length <= BULK_LIMIT;

  const mutation = useMutation({
    mutationFn: ({ body: sent }: Sent) => addHolidays(sent),
    onSuccess: onAdded,
    onError: (error) => recover(error),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: companyQueryKey(identity, companyOrganizationOperations.holidays),
      }),
  });
  const { send, sending } = useSendOnce(mutation.mutateAsync);
  const saving = mutation.isPending;

  const asked = sendable ? JSON.stringify(body) : "";
  const settled = useDebouncedValue(asked, PREVIEW_DELAY);
  const {
    data: preview,
    error: previewError,
    isError: previewFailed,
  } = useQuery({ ...bulkPreviewQuery(identity, body), enabled: sendable && settled === asked });
  useRecordRefusal(previewError);

  const failure = mutation.error;
  const faults = failure ? faultsOf(failure, mutation.variables.ids) : faultsOf(previewError, ids);

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
    if (isStacked()) titleRef.current?.scrollIntoView?.({ block: "start" });
  }, []);
  useEffect(() => {
    if (failure) failureRef.current?.focus();
  }, [failure]);

  function change(next: CopyEntry) {
    setTouched(true);
    mutation.reset();
    setEntries((all) => all.map((entry) => (entry.id === next.id ? next : entry)));
  }

  function takeIslamicDate(entry: CopyEntry) {
    const dates = islamicDates(entry.source.startsOn, year);
    setIslamic((all) => new Map(all).set(entry.id, dates));
    const first = dates.find((date) => date >= today) ?? dates[0];
    if (first) change({ ...startingOn(entry, first), islamic: true });
  }

  function show(id: string) {
    setOpen(id);
    document.getElementById(`copy-entry-${id}`)?.scrollIntoView?.({ block: "nearest" });
  }

  const drawn: CalendarHoliday[] = entries
    .filter((entry) => {
      const state = states.get(entry.id);
      return entry.ticked && (state === "open" || state === "past");
    })
    .map((entry) => ({
      ...entry.source,
      publicId: `${DRAFT}${entry.id}`,
      startsOn: entry.startsOn,
      endsOn: entry.endsOn,
      branches: liveBranches(entry.source),
      canChange: true,
      canCancel: true,
      draft: true,
    }));
  const calendar = [...stored, ...drawn];

  const draftOn = (date: string) => {
    const found = holidaysOn(drawn, date)[0];
    return found && entries.find((entry) => `${DRAFT}${entry.id}` === found.publicId);
  };

  const { drag, start } = useDayDrag<{ held: string; before: CopyEntry }>({
    move({ held, before }, date) {
      const { startsOn } = movedRange(before, held, date, today);
      const last = `${year}-12-31`;
      change({ ...startingOn(before, startsOn > last ? last : startsOn), islamic: false });
    },
    release() {},
    giveUp: ({ before }) => change(before),
  });

  const close = () => (touched ? setDiscarding(true) : onClose());
  const escape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || discarding || saving) return;
    if (event.target instanceof Element && event.target.closest('[role="dialog"]')) return;
    close();
  });
  useEffect(() => {
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, []);

  const told = () => {
    if (previewFailed) return faults.size > 0 ? t("copy.fix") : t("tellUnknown");
    if (settled !== asked || !preview) return t("tellWorking");
    return (
      <>
        {preview.notified === 0 ? (
          t("tellNone")
        ) : (
          <>
            <Trans
              t={t}
              i18nKey="tell"
              count={preview.notified}
              components={{ b: <strong className="text-[var(--color-text)]" /> }}
            />{" "}
            {t("copy.once")}
          </>
        )}
        {preview.alreadyThere > 0 && ` ${t("copy.skipped", { count: preview.alreadyThere })}`}
      </>
    );
  };

  return (
    <div className="grid items-start gap-x-11 gap-y-7 lg:grid-cols-[minmax(0,1fr)_316px]">
      <aside className="min-w-0 lg:order-last lg:border-s lg:border-[var(--color-border)] lg:ps-6">
        <section aria-labelledby="copy-title" className="space-y-3">
          <LeaveGuard
            unsaved={() => touched && !mutation.isSuccess}
            saving={saving}
            words={{
              title: t("leave.title"),
              description: t("leave.description"),
              confirm: t("leave.confirm"),
              stay: t("leave.stay"),
              savingTitle: t("leave.savingTitle"),
              savingDescription: t("leave.savingDescription"),
              savingStay: t("leave.savingStay"),
            }}
          />
          <h2
            id="copy-title"
            ref={titleRef}
            tabIndex={-1}
            className="scroll-mt-4 text-lg font-semibold outline-none"
          >
            {t("copy.title", { from: year - 1, to: year })}
          </h2>
          <p className="text-sm text-[var(--color-text-muted)]">{t("copy.note")}</p>
          <ul className="divide-y divide-[var(--color-border)] border-y border-[var(--color-border)]">
            {entries.map((entry) => {
              const fault = faults.get(entry.id);
              return (
                <CopyEntryRow
                  key={entry.id}
                  entry={entry}
                  state={states.get(entry.id) ?? "open"}
                  today={today}
                  open={open === entry.id}
                  fault={fault && t(fault)}
                  islamic={islamic.get(entry.id)}
                  disabled={saving}
                  onOpen={() => setOpen(open === entry.id ? null : entry.id)}
                  onChange={change}
                  onIslamic={() => takeIslamicDate(entry)}
                  onSameDate={() =>
                    change({
                      ...startingOn(entry, sameDay(entry.source.startsOn, year)),
                      islamic: false,
                    })
                  }
                  onOtherDate={(date) => change({ ...startingOn(entry, date), islamic: true })}
                />
              );
            })}
          </ul>
          {included.length > BULK_LIMIT && (
            <p role="alert" className="text-sm text-[var(--color-danger)]">
              {t("copy.limit", { limit: BULK_LIMIT })}
            </p>
          )}
          {sendable && (
            <p aria-live="polite" className="text-sm text-[var(--color-text-muted)]">
              {told()}
            </p>
          )}
          {failure && (
            <p
              ref={failureRef}
              role="alert"
              tabIndex={-1}
              className="text-sm text-[var(--color-danger)]"
            >
              {faults.size > 0
                ? t("copy.fix")
                : t(`outcome.${classifyMutationFailure(failure).kind}`)}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              isLoading={saving}
              disabled={!sendable}
              onClick={() => {
                if (!sending()) send({ body, ids });
              }}
            >
              {t("copy.save", { count: included.length })}
            </Button>
            <Button intent="dismissive" disabled={saving} onClick={close}>
              {t("close")}
            </Button>
          </div>
        </section>
      </aside>
      <YearCalendar
        year={year}
        today={today}
        holidays={calendar}
        picked={null}
        left={null}
        dragging={drag !== null}
        onChoose={(date) => {
          const entry = draftOn(date);
          if (entry) show(entry.id);
        }}
        onPress={(date) => {
          const entry = draftOn(date);
          if (!entry) return;
          show(entry.id);
          if (!isStacked() && !saving) start({ held: date, before: entry });
        }}
      />
      <ConfirmDialog
        open={discarding}
        title={t("discard.title")}
        description={t("discard.description")}
        confirmLabel={t("discard.confirm")}
        cancelLabel={t("discard.stay")}
        onClose={() => setDiscarding(false)}
        onConfirm={onClose}
      />
    </div>
  );
}

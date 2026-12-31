import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useCompanyToday } from "@/features/company-shifts";
import { isCompanyBlocked, OperationRefusal, useCompanyAccess } from "@/shared/api";
import { cn } from "@/shared/lib/cn";
import { Button } from "@/shared/ui/button";
import { CompanyAccessNotice } from "@/shared/ui/company-access-notice";
import { ConfirmDialog } from "@/shared/ui/confirm-dialog";
import { Skeleton } from "@/shared/ui/skeleton";

import { type Holiday, holidayBranchesQuery, holidaysQuery } from "../api/holidays";
import { type DateRange, holidaysOn, movedRange, pickedRange } from "../model/calendar";
import { unlistedRecords } from "../model/history";
import { draftOf, type HolidayDraft, isUnsaved, newDraft } from "../model/holiday-form";
import { ComingUp } from "./coming-up";
import { CopyYear } from "./copy-year";
import { isStacked } from "./day-cell";
import { DayHolidays } from "./day-holidays";
import { HolidayForm } from "./holiday-form";
import { useDayDrag } from "./use-day-drag";
import { YearCalendar } from "./year-calendar";

interface HolidaysPageProps {
  year?: number;
  /** `saved` leaves without asking: the form that was saved is closing. */
  onYearChange: (year: number, saved?: boolean) => void;
}

interface Editor {
  /** A new form for each opening, so that nothing of the last one stays. */
  key: number;
  year: number;
  publicId: string | null;
  seen: Holiday | null;
  opened: HolidayDraft | null;
  draft: HolidayDraft;
}

interface Drag {
  held: string;
  /** The days being moved, or null while days are being picked. */
  moving: DateRange | null;
  /** The form as it was, for Escape to put back. */
  before: Editor | null;
  /** The held day holds other holidays too, which a release without movement offers. */
  shared: boolean;
}

const NO_HOLIDAYS: readonly Holiday[] = [];

export function HolidaysPage({ year: asked, onYearChange }: HolidaysPageProps) {
  const { t, i18n } = useTranslation("holidays");
  const access = useCompanyAccess();
  const identity = access.user?.publicId ?? "";
  const { today } = useCompanyToday(access.user?.companyTimeZone);
  const year = asked ?? Number(today.slice(0, 4));
  const { data, error, isError, isPending, refetch } = useQuery({
    ...holidaysQuery(identity, year),
    enabled: Boolean(identity),
  });
  const holidays = data?.items ?? NO_HOLIDAYS;
  const earlier = data?.earlier ?? NO_HOLIDAYS;
  const bulk = access.availability("POST /api/v1/company/holidays/bulk");
  // A past year takes no new holidays.
  const copiesInto = bulk.state === "enabled" && year >= Number(today.slice(0, 4));
  const { data: lastYear } = useQuery({
    ...holidaysQuery(identity, year - 1),
    enabled: Boolean(identity) && copiesInto,
  });
  const copyable = copiesInto
    ? (lastYear?.items ?? []).filter(
        (holiday) => !holiday.cancelled && holiday.startsOn.startsWith(`${year - 1}-`),
      )
    : NO_HOLIDAYS;
  const emptyYear = !holidays.some((holiday) => holiday.startsOn.startsWith(`${year}-`));
  const [copyingYear, setCopyingYear] = useState<number | null>(null);
  const copying = copyingYear === year && data !== undefined;

  const [editorState, setEditor] = useState<Editor | null>(null);
  // Leaving the year leaves its form.
  const editor = editorState?.year === year ? editorState : null;
  const [dayState, setDay] = useState<{ date: string; year: number } | null>(null);
  /** The day whose holidays are offered to choose from. */
  const chosenDay = dayState?.year === year ? dayState.date : null;
  /** What the person asked for while the form holds unsaved typing. */
  const [discarding, setDiscarding] = useState<{ then: () => void } | null>(null);
  const [success, setSuccess] = useState<
    "saved" | "cancelled" | "correction.saved" | "removed" | "copy.done" | "copy.nothing" | null
  >(null);
  // Set when a draft is closed, to give the focus back to what starts one.
  const copyClosed = useRef(false);
  const successRef = useRef<HTMLParagraphElement>(null);
  const openings = useRef(0);
  // What had the focus before the form, to give it back.
  const opener = useRef<Element | null>(null);

  const create = access.availability("POST /api/v1/company/holidays");
  const update = access.availability("PUT /api/v1/company/holidays/{holidayPublicId}");
  const cancel = access.availability("POST /api/v1/company/holidays/{holidayPublicId}/cancel");
  const readBranches = access.availability("GET /api/v1/company/branches").state === "enabled";
  const { data: branches } = useQuery({
    ...holidayBranchesQuery(identity),
    enabled: Boolean(identity) && readBranches && editor !== null,
  });

  const corrections = access.availability("POST /api/v1/company/holidays/corrections");
  const allowed = {
    correct: corrections.state === "enabled" && update.state === "enabled",
    create: create.state === "enabled",
    change: update.state === "enabled",
    cancel: cancel.state === "enabled",
  };
  const current = editor?.publicId
    ? holidays.find((holiday) => holiday.publicId === editor.publicId)
    : undefined;
  const unsaved = editor !== null && isUnsaved(editor.draft, editor.opened);

  useEffect(() => {
    // A form opened since the save keeps the focus.
    if (success && !document.activeElement?.closest("form")) successRef.current?.focus();
  }, [success]);

  function unlessUnsaved(then: () => void) {
    if (unsaved) setDiscarding({ then });
    else then();
  }

  function show(holiday: Holiday | null, range?: DateRange) {
    openings.current += 1;
    if (!editor && !chosenDay) opener.current = document.activeElement;
    setSuccess(null);
    setDay(null);
    setEditor({
      key: openings.current,
      year,
      publicId: holiday?.publicId ?? null,
      seen: holiday,
      opened: holiday ? draftOf(holiday) : null,
      draft: holiday ? draftOf(holiday) : newDraft(range),
    });
  }

  function copy() {
    unlessUnsaved(() => {
      openings.current += 1;
      setSuccess(null);
      setEditor(null);
      setDay(null);
      setCopyingYear(year);
    });
  }

  function offer(date: string) {
    openings.current += 1;
    if (!editor && !chosenDay) opener.current = document.activeElement;
    setSuccess(null);
    setEditor(null);
    setDay({ date, year });
  }

  function close() {
    setEditor(null);
    setDay(null);
    const from = opener.current;
    if (from instanceof HTMLElement && from.isConnected) from.focus();
  }
  const change = (draft: Partial<HolidayDraft>) =>
    setEditor((now) => now && { ...now, draft: { ...now.draft, ...draft } });

  // The holiday being written is shown where the form has it.
  const draft = editor?.draft;
  const written = draft && draft.startsOn !== "" && draft.endsOn >= draft.startsOn ? draft : null;
  const displayed =
    written && current
      ? holidays.map((holiday) =>
          holiday.publicId === current.publicId
            ? {
                ...holiday,
                startsOn: written.startsOn,
                endsOn: written.endsOn,
                wholeCompany: written.wholeCompany,
              }
            : holiday,
        )
      : holidays;
  const picked = written && editor?.publicId === null ? written : null;
  const left =
    written &&
    current &&
    (current.startsOn !== written.startsOn || current.endsOn !== written.endsOn)
      ? current
      : null;

  const at = (date: string) => holidaysOn(displayed, date);
  // A day before today takes a correction; with it, days may be picked from any day.
  const floor = allowed.correct ? "" : today;
  const adds = (date: string) => (date < today ? allowed.correct : allowed.create);

  const { drag, start: setDrag } = useDayDrag<Drag>({
    move(dragged, date) {
      change(
        dragged.moving
          ? movedRange(dragged.moving, dragged.held, date, floor)
          : pickedRange(dragged.held, date, floor),
      );
    },
    release(dragged, moved) {
      if (dragged.shared && !moved) choose(dragged.held);
    },
    giveUp({ before }) {
      if (before) {
        // The form put back is the current one again, so that its save closes it.
        openings.current = before.key;
        setEditor(before);
      } else close();
    },
  });
  const dragging = drag !== null;

  /** A tap or the keyboard: the form, with nothing dragged. */
  function choose(date: string) {
    const [holiday, ...others] = at(date);
    if (others.length > 0) {
      unlessUnsaved(() => offer(date));
      return;
    }
    if (holiday) {
      if (holiday.publicId === editor?.publicId) return;
      unlessUnsaved(() => show(holidays.find((h) => h.publicId === holiday.publicId) ?? holiday));
      return;
    }
    if (!adds(date)) return;
    const range = { startsOn: date, endsOn: date };
    if (editor && editor.publicId === null) change(range);
    else unlessUnsaved(() => show(null, range));
  }

  /** A mouse press opens as a tap does, and may go on to drag. */
  function press(date: string) {
    const here = at(date);
    const held = here.find((h) => h.publicId === editor?.publicId);
    if (here.length > 1 && !held) {
      choose(date);
      return;
    }
    const shared = here.length > 1;
    const holiday = held ?? here[0];
    const mine = held !== undefined;
    const other = holiday ? !mine : editor !== null && editor.publicId !== null;
    // A question cannot be answered in the middle of a drag.
    if (other && unsaved) {
      choose(date);
      return;
    }
    const before = editor;
    if (holiday) {
      const stored = holidays.find((h) => h.publicId === holiday.publicId) ?? holiday;
      if (!mine) show(stored);
      // Where the form opens above the calendar, the page moves under a held mouse.
      const movable =
        allowed.correct || (allowed.change && stored.canChange && stored.startsOn >= today);
      if (!isStacked() && movable) setDrag({ held: date, moving: holiday, before, shared });
      else if (shared) choose(date);
      return;
    }
    if (!adds(date)) return;
    const range = { startsOn: date, endsOn: date };
    if (editor && editor.publicId === null) change(range);
    else show(null, range);
    if (!isStacked()) setDrag({ held: date, moving: null, before, shared });
  }

  const escape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || discarding) return;
    if (!editor && !chosenDay) return;
    // An open picker or dialog has Escape first.
    if (event.target instanceof Element && event.target.closest('[role="dialog"]')) return;
    unlessUnsaved(close);
  });

  useEffect(() => {
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, []);

  useEffect(() => {
    if (copying || !copyClosed.current) return;
    copyClosed.current = false;
    document.querySelector<HTMLElement>("[data-copy]")?.focus();
  }, [copying]);

  if (isCompanyBlocked(error)) throw error;
  if (error instanceof OperationRefusal && [403, 404].includes(error.status)) throw error;
  if (!access.user) return null;

  const [Back, Forward] =
    i18n.dir() === "rtl" ? [ChevronRight, ChevronLeft] : [ChevronLeft, ChevronRight];
  const yearButton = (step: number, label: string, Icon: typeof ChevronLeft) => (
    <Button intent="toggle" iconOnly aria-label={label} onClick={() => onYearChange(year + step)}>
      <Icon aria-hidden="true" size={17} />
    </Button>
  );

  return (
    <div className="space-y-5">
      {access.policy && <CompanyAccessNotice {...access.policy} />}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <div className="flex items-center gap-1">
          {yearButton(-1, t("previousYear"), Back)}
          <span className="text-[26px] leading-none tabular-nums text-[var(--color-text-muted)]">
            {year}
          </span>
          {yearButton(1, t("nextYear"), Forward)}
        </div>
        {/* Always there, so that a message coming or going moves nothing under the mouse. */}
        <p ref={successRef} role="status" tabIndex={-1} className="ms-auto text-sm font-medium">
          {success && t(success)}
        </p>
        {!copying && !emptyYear && copyable.length > 0 && (
          <Button data-copy variant="secondary" onClick={copy}>
            {t("copy.from", { year: year - 1 })}
          </Button>
        )}
        {!copying && (create.state !== "hidden" || allowed.correct) && !(isError && !data) && (
          <Button
            disabled={!(allowed.create || allowed.correct) || !data}
            leadingIcon={<Plus aria-hidden="true" size={15} />}
            onClick={() => unlessUnsaved(() => show(null))}
          >
            {t("add")}
          </Button>
        )}
      </header>
      {isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <p>{t("state.loadFailed")}</p>
          <Button intent="action" size="sm" onClick={() => void refetch()}>
            {t("state.retry")}
          </Button>
        </div>
      )}
      {!data ? (
        isPending && <Skeleton className="h-96 w-full" />
      ) : copying ? (
        <CopyYear
          identity={identity}
          year={year}
          today={today}
          stored={holidays}
          previous={copyable}
          onClose={() => {
            copyClosed.current = true;
            setCopyingYear(null);
          }}
          onAdded={(added) => {
            setCopyingYear(null);
            setSuccess(added > 0 ? "copy.done" : "copy.nothing");
          }}
        />
      ) : (
        <div className="grid items-start gap-x-11 gap-y-7 lg:grid-cols-[minmax(0,1fr)_316px]">
          <aside
            className={cn(
              "lg:order-last lg:sticky lg:top-4 lg:border-s lg:border-[var(--color-border)] lg:ps-6",
              // The calendar gives no layout jump whichever of the two is beside it.
              "min-w-0",
            )}
          >
            {editor ? (
              <HolidayForm
                key={editor.key}
                identity={identity}
                year={year}
                today={today}
                publicId={editor.publicId}
                seen={editor.seen}
                current={current}
                earlier={earlier}
                draft={editor.draft}
                opened={editor.opened}
                branches={readBranches ? (branches?.items ?? []) : null}
                allowed={allowed}
                onDraft={change}
                onSeen={(seen) =>
                  setEditor((now) => (now?.key === editor.key ? { ...now, seen } : now))
                }
                onClose={() => unlessUnsaved(close)}
                onSaved={(command) => {
                  const body = command.kind === "correct" ? command.body.holiday : undefined;
                  setSuccess(
                    command.kind === "cancel"
                      ? "cancelled"
                      : command.kind !== "correct"
                        ? "saved"
                        : body
                          ? "correction.saved"
                          : "removed",
                  );
                  // A form opened while this one was saving stays.
                  if (openings.current !== editor.key) return;
                  close();
                  const stored =
                    command.kind === "add" || command.kind === "change" ? command.body : body;
                  if (!stored) return;
                  const { startsOn, endsOn } = stored;
                  if (endsOn < `${year}-01-01` || startsOn > `${year}-12-31`)
                    onYearChange(Number(startsOn.slice(0, 4)), true);
                }}
              />
            ) : chosenDay ? (
              <DayHolidays
                key={chosenDay}
                date={chosenDay}
                holidays={holidaysOn(holidays, chosenDay)}
                onOpen={(holiday) => show(holiday)}
                onClose={close}
              />
            ) : (
              <ComingUp
                identity={identity}
                offer={
                  emptyYear && copyable.length > 0
                    ? { total: copyable.length, onCopy: copy }
                    : undefined
                }
                year={year}
                today={today}
                holidays={holidays}
                removed={unlistedRecords(holidays, earlier)}
                earlier={earlier}
                onOpen={(holiday) => show(holiday)}
              />
            )}
          </aside>
          <YearCalendar
            year={year}
            today={today}
            holidays={displayed}
            picked={picked}
            left={left}
            dragging={dragging}
            onChoose={choose}
            onPress={press}
          />
        </div>
      )}
      <ConfirmDialog
        open={discarding !== null}
        title={t("discard.title")}
        description={t("discard.description")}
        confirmLabel={t("discard.confirm")}
        cancelLabel={t("discard.stay")}
        onClose={() => setDiscarding(null)}
        onConfirm={() => {
          discarding?.then();
          setDiscarding(null);
        }}
      />
    </div>
  );
}

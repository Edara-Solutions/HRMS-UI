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
import { draftOf, type HolidayDraft, isUnsaved, newDraft } from "../model/holiday-form";
import { ComingUp } from "./coming-up";
import { dateOf, isStacked } from "./day-cell";
import { DayHolidays } from "./day-holidays";
import { HolidayForm } from "./holiday-form";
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

  const [editorState, setEditor] = useState<Editor | null>(null);
  // Leaving the year leaves its form.
  const editor = editorState?.year === year ? editorState : null;
  const [drag, setDrag] = useState<Drag | null>(null);
  const [dayState, setDay] = useState<{ date: string; year: number } | null>(null);
  /** The day whose holidays are offered to choose from. */
  const chosenDay = dayState?.year === year ? dayState.date : null;
  /** What the person asked for while the form holds unsaved typing. */
  const [discarding, setDiscarding] = useState<{ then: () => void } | null>(null);
  const [success, setSuccess] = useState<"saved" | "cancelled" | null>(null);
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

  const allowed = {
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
    if (date < today || !allowed.create) return;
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
      if (!isStacked() && allowed.change && stored.canChange && stored.startsOn >= today)
        setDrag({ held: date, moving: holiday, before, shared });
      else if (shared) choose(date);
      return;
    }
    if (date < today || !allowed.create) return;
    const range = { startsOn: date, endsOn: date };
    if (editor && editor.publicId === null) change(range);
    else show(null, range);
    if (!isStacked()) setDrag({ held: date, moving: null, before, shared });
  }

  const dragTo = useEffectEvent((date: string) => {
    if (!drag) return;
    change(
      drag.moving
        ? movedRange(drag.moving, drag.held, date, today)
        : pickedRange(drag.held, date, today),
    );
  });
  const release = useEffectEvent((moved: boolean) => {
    if (drag?.shared && !moved) choose(drag.held);
    setDrag(null);
  });
  const giveUp = useEffectEvent(() => {
    if (drag?.before) {
      // The form put back is the current one again, so that its save closes it.
      openings.current = drag.before.key;
      setEditor(drag.before);
    } else if (drag) close();
    setDrag(null);
  });
  const escape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented || discarding) return;
    if (!editor && !chosenDay) return;
    // An open picker or dialog has Escape first.
    if (event.target instanceof Element && event.target.closest('[role="dialog"]')) return;
    unlessUnsaved(close);
  });

  const dragging = drag !== null;
  const held = drag?.held;
  useEffect(() => {
    if (!dragging) return;
    let over: string | undefined;
    let moved = false;
    const move = (event: globalThis.PointerEvent) => {
      // The release can be lost, as when a menu takes it.
      if (event.buttons === 0) {
        setDrag(null);
        return;
      }
      const date = dateOf(document.elementFromPoint(event.clientX, event.clientY));
      if (date && date !== over) dragTo(date);
      over = date ?? over;
      moved ||= date !== undefined && date !== held;
    };
    const drop = () => release(moved);
    const abandon = () => setDrag(null);
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      giveUp();
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", drop);
    document.addEventListener("pointercancel", abandon);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", drop);
      document.removeEventListener("pointercancel", abandon);
      document.removeEventListener("keydown", key, true);
    };
  }, [dragging, held]);
  useEffect(() => {
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, []);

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
        {create.state !== "hidden" && !(isError && !data) && (
          <Button
            disabled={!allowed.create || !data}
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
                  setSuccess(command.kind === "cancel" ? "cancelled" : "saved");
                  // A form opened while this one was saving stays.
                  if (openings.current !== editor.key) return;
                  close();
                  if (command.kind === "cancel") return;
                  const { startsOn, endsOn } = command.body;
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
                year={year}
                today={today}
                holidays={holidays}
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

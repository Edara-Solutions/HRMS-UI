import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { useCompanyAccess } from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";

import { assignmentHistoryQuery, dayChangeHistoryQuery, type HistoryChange } from "../api/history";
import type { ScheduledPerson } from "../model/assignment";
import {
  dayTask,
  historyEntries,
  type HistoryEntry,
  type HistoryTask,
  isCorrectable,
  shiftTask,
} from "../model/history";
import { CancelPlan } from "./cancel-plan";
import { CorrectionForm, type FailedChange } from "./correction-form";
import { HistoryRecord } from "./history-entry";
import { PanelShell } from "./panel-shell";
import { useHistoryRights } from "./use-history-rights";

interface HistoryPanelProps {
  person: ScheduledPerson;
  task: HistoryTask | null;
  done: "corrected" | "cancelled" | undefined;
  onTask: (task: HistoryTask | null) => void;
  onSave: (change: HistoryChange) => void;
  onBack: () => void;
  onClose: () => void;
  saving: boolean;
  failed: FailedChange | null;
}

/** Which button opened a task, so that closing it goes back there. */
const keyOf = (task: HistoryTask) =>
  task.kind === "shift" && !task.record ? "add" : `${task.kind}:${task.record?.publicId}`;

/** Someone's Shifts and changed days, newest first, and what may be done about each. */
export function HistoryPanel(props: HistoryPanelProps) {
  const { person, task, done, onTask, onSave, onBack, onClose, saving, failed } = props;
  const { t } = useTranslation("shift-assignments");
  const identity = useCompanyAccess().user?.publicId ?? "";
  const rights = useHistoryRights();
  const { publicId } = person;
  const assignments = useQuery({
    ...assignmentHistoryQuery(identity, publicId, rights.seesReasons),
    enabled: rights.reads,
  });
  const days = useInfiniteQuery({
    ...dayChangeHistoryQuery(identity, publicId, rights.seesReasons),
    enabled: rights.reads,
  });

  // Without the right there is no correction to keep, nor a reason typed for one.
  const dropped = task !== null && task.kind !== "cancel" && !rights.seesReasons;
  useEffect(() => {
    if (dropped) onTask(null);
  }, [dropped, onTask]);

  const root = useRef<HTMLDivElement>(null);
  const notice = useRef<HTMLOutputElement>(null);
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (task) {
      opened.current = keyOf(task);
      return;
    }
    const from = opened.current;
    opened.current = null;
    if (!from) return;
    if (done) notice.current?.focus();
    else root.current?.querySelector<HTMLElement>(`[data-task="${from}"]`)?.focus();
  }, [task, done]);

  const loaded = days.data?.pages.flatMap((page) => [...page.items].reverse()).reverse() ?? [];
  const entries = historyEntries(assignments.data?.items ?? [], loaded);
  const byId = new Map(entries.map((entry) => [entry.record.publicId, entry]));

  function form(current: HistoryTask) {
    const close = () => onTask(null);
    const common = { person, saving, failed, onClose: close };
    if (current.kind === "cancel")
      return (
        <CancelPlan
          {...common}
          record={current.record}
          onConfirm={() =>
            onSave({ kind: "cancel", publicId, assignmentPublicId: current.record.publicId })
          }
        />
      );
    if (dropped) return null;
    return (
      <CorrectionForm
        {...common}
        task={current}
        records={assignments.data?.items ?? []}
        onChange={onTask}
        onSave={onSave}
        closed={!rights.corrects}
      />
    );
  }

  const offer = (next: HistoryTask, words: string) => (
    <Button
      intent={next.kind === "remove" || next.kind === "removeDay" ? "dismissive" : "utility"}
      size="sm"
      data-task={keyOf(next)}
      onClick={() => onTask(next)}
    >
      {words}
    </Button>
  );

  function actions(entry: HistoryEntry) {
    if (entry.kind === "shift" && entry.record.state === "SCHEDULED")
      return rights.cancels
        ? offer({ kind: "cancel", record: entry.record }, t("history.cancel"))
        : null;
    if (!rights.corrects || !isCorrectable(entry, person.today)) return null;
    return entry.kind === "shift" ? (
      <>
        {offer(shiftTask(entry.record), t("history.correct"))}
        {offer({ kind: "remove", record: entry.record, reason: "" }, t("history.remove"))}
      </>
    ) : (
      <>
        {offer(dayTask(entry.record), t("history.correct"))}
        {offer({ kind: "removeDay", record: entry.record, reason: "" }, t("history.remove"))}
      </>
    );
  }

  function under(entry: HistoryEntry) {
    // One thing at a time, so that nothing typed is replaced by another press.
    if (!task) {
      const offered = actions(entry);
      return offered && <div className="flex flex-wrap gap-1.5">{offered}</div>;
    }
    return task.record?.publicId === entry.record.publicId ? form(task) : null;
  }

  function list() {
    if (assignments.isPending || days.isPending) return <Skeleton className="h-36 w-full" />;
    if ((assignments.isError && !assignments.data) || (days.isError && !days.data))
      return (
        <div role="alert" className="space-y-2 text-sm">
          <p>{t("history.failed")}</p>
          <Button
            intent="action"
            size="sm"
            onClick={() => {
              void assignments.refetch();
              void days.refetch();
            }}
          >
            {t("list.retry")}
          </Button>
        </div>
      );
    return (
      <>
        {entries.length === 0 && <p className="text-sm">{t("history.empty")}</p>}
        <ul
          aria-label={t("history.list")}
          className="divide-y divide-[var(--color-border)] rounded-[var(--radius-md)] border border-[var(--color-border)] empty:hidden"
        >
          {entries.map((entry) => (
            <HistoryRecord
              key={entry.record.publicId}
              entry={entry}
              replacement={byId.get(entry.record.corrected?.replacedByPublicId ?? "")}
              reasons={rights.seesReasons}
            >
              {under(entry)}
            </HistoryRecord>
          ))}
        </ul>
        {days.hasNextPage && (
          <Button
            intent="action"
            size="sm"
            isLoading={days.isFetchingNextPage}
            onClick={() => void days.fetchNextPage()}
          >
            {t("history.earlier")}
          </Button>
        )}
      </>
    );
  }

  return (
    <PanelShell title={t("history.title", { name: person.name })} saving={saving} onClose={onClose}>
      <div ref={root} className="space-y-3 text-[13px]">
        {/* Leaving for the assigning form would drop what was typed here. */}
        {!task && (
          <Button intent="action" size="sm" disabled={saving} onClick={onBack}>
            {t("history.back")}
          </Button>
        )}
        {done && !task && (
          <output
            ref={notice}
            tabIndex={-1}
            className="block rounded-[var(--radius-md)] bg-[var(--color-success-soft)] px-3 py-2 text-[13px]"
          >
            {t(`history.${done}`)}
          </output>
        )}
        {!rights.reads && <p className="text-sm">{t("panel.notAllowed")}</p>}
        {rights.reads && !task && rights.corrects && (
          <Button intent="dismissive" size="sm" data-task="add" onClick={() => onTask(shiftTask())}>
            {t("history.addPast")}
          </Button>
        )}
        {task && task.kind === "shift" && !task.record && form(task)}
        {rights.reads && list()}
      </div>
    </PanelShell>
  );
}

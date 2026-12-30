import { useRef, useState } from "react";

import {
  type AssignDraft,
  draftFor,
  emptyDraft,
  isChanged,
  type ScheduledPerson,
} from "../model/assignment";
import type { RefusedPerson } from "../model/bulk";
import { type HistoryTask, isTaskChanged } from "../model/history";
import type { BulkResult } from "./bulk-result-panel";
import { type SaveVariables, useAssignmentSaves } from "./use-assignment-saves";
import type { useSelection } from "./use-selection";

/** One person, those ticked, or nobody. */
type Opened = ScheduledPerson | "many" | null;

/** What was last written from the history, to be said there. */
type Done = "corrected" | "cancelled";

/** Where the reader was before the form: on the bar of those ticked, or on a person. */
export type ReturnTo = "bar" | { person: string };

interface Assignment {
  selection: ReturnType<typeof useSelection>;
  /** People as last read, so that an open form follows their own day. */
  listed: readonly ScheduledPerson[];
  companyToday: string;
  /** The form has closed, and focus is due where the reader was. */
  onClosed: (to: ReturnTo) => void;
}

/**
 * The form of one person or of many, from opening it to what was saved. It knows who is ticked and
 * not where they were chosen, so a list is one of the places that can use it.
 */
export function useAssignment({ selection, listed, companyToday, onClosed }: Assignment) {
  const [opened, setOpened] = useState<Opened>(null);
  const [draft, setDraft] = useState<AssignDraft>(emptyDraft);
  /** What was asked for while a changed form was open: another person, or closing it. */
  const [asked, setAsked] = useState<{ next: Opened; given?: AssignDraft } | null>(null);
  const [saved, setSaved] = useState<SaveVariables | null>(null);
  const [result, setResult] = useState<BulkResult | null>(null);
  /** `null` while the person's panel assigns; their history once it is shown. */
  const [history, setHistory] = useState<{ task: HistoryTask | null; done?: Done } | null>(null);
  /** Whether the open form was asked for from the bar of those ticked. */
  const fromBar = useRef(false);

  const saves = useAssignmentSaves({
    onSaved: (variables) => {
      setSaved(variables);
      selection.tick([{ publicId: variables.publicId }], false);
      setOpened(null);
      setDraft(emptyDraft);
      onClosed({ person: variables.publicId });
    },
    onSavedMany: (answer) => {
      setResult(answer);
      // Those it is done with are no longer ticked; those not assigned stay.
      selection.tick([...answer.assigned, ...answer.unchanged], false);
    },
    onChanged: ({ kind }) => {
      // The mutation still holds the reason.
      saves.change.reset();
      setHistory({ task: null, done: kind === "cancel" ? "cancelled" : "corrected" });
    },
  });

  const latest = (someone: ScheduledPerson) =>
    listed.find((item) => item.publicId === someone.publicId) ?? someone;
  const person = opened && opened !== "many" ? latest(opened) : null;
  const many = opened === "many";
  const ticked = [...selection.selected.values()].map(latest);
  const typed = isTaskChanged(history?.task ?? null);
  const dirty =
    result === null &&
    (many ? isChanged(draft, null) : person !== null && (isChanged(draft, person) || typed));

  function show(next: Opened, given?: AssignDraft) {
    saves.reset();
    setSaved(null);
    setHistory(null);
    setDraft(given ?? (next && next !== "many" ? draftFor(next) : emptyDraft));
    setAsked(null);
    // Closing a result ends its choice: a tick on someone gone from the list cannot be undone.
    if (result) {
      const covered = [...result.people.keys()].map((publicId) => ({ publicId }));
      selection.tick(covered, false);
    }
    setResult(null);
    if (!next && opened)
      onClosed(opened === "many" || fromBar.current ? "bar" : { person: opened.publicId });
    setOpened(next);
  }

  /** A save on the way keeps its form, which says how it went. */
  const busy = () => saves.sending() || saves.saving;

  function ask(next: Opened, given?: AssignDraft) {
    if (busy()) return;
    if (!given && next && next !== "many" && person?.publicId === next.publicId) return;
    if (dirty) setAsked({ next, given });
    else show(next, given);
  }

  return {
    companyToday,
    draft,
    setDraft,
    person,
    many,
    ticked,
    dirty,
    history,
    showHistory(shown: boolean) {
      if (!busy()) setHistory(shown ? { task: null } : null);
    },
    /** Opens, fills or closes the form inside the history. */
    setTask(task: HistoryTask | null) {
      if (busy()) return;
      saves.change.reset();
      setHistory({ task });
    },
    saved,
    result,
    saves,
    isOpen: opened !== null,
    // "Fix these" replaces the ticks, so none is taken while there is a result or one on the way.
    locked: saves.many.isPending || result !== null,
    leaveOut: (out: ScheduledPerson) => selection.tick([out], false),
    /** `given` is what the form opens with, when the board has filled it. */
    open(someone: ScheduledPerson, given?: AssignDraft) {
      fromBar.current = false;
      ask(someone, given && { ...given, placed: true });
    },
    /** Closes a form the board filled, asking nothing. */
    putBack() {
      if (!busy()) show(null);
    },
    /** One ticked person has the fuller form of one person; several have the form for many. */
    openTicked() {
      const [only] = ticked;
      fromBar.current = true;
      ask(ticked.length === 1 && only ? only : "many");
    },
    close: () => ask(null),
    fix(refused: RefusedPerson[]) {
      const again = refused.flatMap(({ publicId }) => result?.people.get(publicId) ?? []);
      saves.many.reset();
      setResult(null);
      selection.only(again);
    },
    asking: asked !== null,
    stay: () => setAsked(null),
    discard: () => show(asked?.next ?? null, asked?.given),
  };
}

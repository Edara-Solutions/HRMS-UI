import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect } from "react";

import { OperationRefusal, useCompanyAccess, useRecordRefusal } from "@/shared/api";

import { assignmentPreviewQuery } from "../api/assign-shift";
import { readPerson } from "../api/people-schedules";
import {
  type AssignDraft,
  type AssignmentBody,
  effectOf,
  holdsForGood,
  readDraft,
  readRefusal,
  type ScheduledPerson,
} from "../model/assignment";
import { useReadShiftsAgain } from "./use-assign-shifts";

export interface SaveAttempt {
  body: AssignmentBody;
  error: unknown;
}

interface Check {
  person: ScheduledPerson;
  draft: AssignDraft;
  /** The Shift the draft names, once it is among those offered. */
  chosen: { publicId: string; repeats: string } | undefined;
  /** The last save, when it failed. */
  failed: SaveAttempt | null;
}

/** What the form's request would do for one person, and what is wrong with it. */
export function useAssignmentCheck({ person, draft, chosen, failed }: Check) {
  const identity = useCompanyAccess().user?.publicId ?? "";
  // Read again after a refused first day: their day may have turned, or they may have left.
  const reread = useMutation({ mutationFn: () => readPerson(person) });
  const read = reread.data?.person;
  const today = read && read.today > person.today ? read.today : person.today;
  const hireDate = read?.hireDate ?? person.hireDate;
  const { body, problems } = readDraft(draft, today);
  const preview = useQuery({
    ...assignmentPreviewQuery(identity, person.publicId, body),
    enabled: body !== null && chosen !== undefined,
  });
  useRecordRefusal(preview.error);

  // The save's answer counts while the form still asks for the same.
  const sameAsSaved = failed !== null && JSON.stringify(failed.body) === JSON.stringify(body);
  const error = sameAsSaved ? failed.error : preview.isFetching ? null : preview.error;
  const hasLeft = reread.data?.hasLeft ?? false;
  const refusal = body ? readRefusal(error, { today, hireDate }, body, hasLeft) : null;
  const refusedStart =
    error instanceof OperationRefusal &&
    error.code !== "WORK_PERIODS_CLASH" &&
    error.invalidParams.some((path) => path.replace(/^\//, "") === "startsOn")
      ? error
      : null;
  const { mutate: readAgain } = reread;
  useEffect(() => {
    if (refusedStart) readAgain();
  }, [refusedStart, readAgain]);
  useReadShiftsAgain(refusal?.reason === "notFound");

  // Another last day or first day of the Shift they have is still a change.
  const held = !draft.board && chosen !== undefined && holdsForGood(person, chosen);
  const checked = body !== null && chosen !== undefined && preview.isSuccess && !preview.isFetching;
  return {
    today,
    hireDate,
    body,
    problems,
    preview,
    refusal,
    clashes: error instanceof OperationRefusal ? error.clashes : undefined,
    // What is wrong with a first day is said once their day has been read again.
    unsure: refusedStart !== null && !reread.isSuccess && !reread.isError,
    /** The save that failed for what the form still asks. */
    failedSave: sameAsSaved ? failed : null,
    held,
    changes: checked && effectOf(preview.data, body, held).kind !== "same",
  };
}

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { companyShiftsQuery, useSendOnce } from "@/features/company-shifts";
import { useCompanyAccess, useCompanyMutationRecovery } from "@/shared/api";

import {
  assignmentPreviewRoot,
  assignShift,
  assignShiftToMany,
  bulkPreviewRoot,
} from "../api/assign-shift";
import {
  correctionPreviewRoots,
  type HistoryChange,
  historyRoots,
  saveHistoryChange,
} from "../api/history";
import { peopleSchedulesRoot } from "../api/people-schedules";
import type { AssignmentBody } from "../model/assignment";
import type { BulkSave } from "./assign-many-panel";
import type { BulkResult } from "./bulk-result-panel";

export interface SaveVariables {
  publicId: string;
  name: string;
  shift: string;
  body: AssignmentBody;
}

interface Saves {
  onSaved: (saved: SaveVariables) => void;
  onSavedMany: (result: BulkResult) => void;
  /** A correction or a cancellation from someone's history has been written. */
  onChanged: (change: HistoryChange) => void;
}

/** Saving for one person and for many, each sent once, and what is read again afterwards. */
export function useAssignmentSaves({ onSaved, onSavedMany, onChanged }: Saves) {
  const identity = useCompanyAccess().user?.publicId ?? "";
  const recover = useCompanyMutationRecovery();
  const queryClient = useQueryClient();
  const readAgain = () =>
    queryClient.invalidateQueries({ queryKey: peopleSchedulesRoot(identity) });
  // Read again before the failure is said: a Shift or a day may be what changed.
  async function failed(error: unknown, previews: readonly (readonly unknown[])[]) {
    await recover(error);
    await Promise.all(
      [peopleSchedulesRoot(identity), companyShiftsQuery(identity).queryKey, ...previews].map(
        (queryKey) => queryClient.invalidateQueries({ queryKey }),
      ),
    );
  }

  const one = useMutation({
    retry: false,
    mutationFn: ({ publicId, body }: SaveVariables) => assignShift({ publicId, body }),
    onSuccess: async (_answer, variables) => {
      // The panel stays until the list shows the new state.
      await readAgain();
      onSaved(variables);
    },
    onError: (error) => failed(error, [assignmentPreviewRoot(identity)]),
  });
  const onceOne = useSendOnce(one.mutateAsync);

  const many = useMutation({
    retry: false,
    mutationFn: ({ body }: BulkSave) => assignShiftToMany(body),
    onSuccess: async (answer, { shift, people }) => {
      await readAgain();
      // The server names nobody it does not have, who was still chosen by name.
      const notAssigned = answer.notAssigned.map((refused) => ({
        ...refused,
        name: refused.name ?? people.find((p) => p.publicId === refused.publicId)?.name ?? null,
      }));
      onSavedMany({
        ...answer,
        notAssigned,
        shift,
        people: new Map(people.map((person) => [person.publicId, person])),
      });
    },
    onError: (error) => failed(error, [bulkPreviewRoot(identity)]),
  });
  const onceMany = useSendOnce(many.mutateAsync);

  const change = useMutation({
    retry: false,
    mutationFn: saveHistoryChange,
    // A reason is not kept once its form is gone.
    gcTime: 0,
    onSuccess: async (_answer, variables) => {
      await Promise.all(
        [peopleSchedulesRoot(identity), ...historyRoots(identity, variables.publicId)].map(
          (queryKey) => queryClient.invalidateQueries({ queryKey }),
        ),
      );
      onChanged(variables);
    },
    // It may have been written all the same, so the history is read again too.
    onError: (error, { publicId }) =>
      failed(error, [...correctionPreviewRoots(identity), ...historyRoots(identity, publicId)]),
  });
  const onceChange = useSendOnce(change.mutateAsync);

  return {
    one,
    many,
    change,
    send: onceOne.send,
    sendMany: onceMany.send,
    sendChange: onceChange.send,
    sending: () => onceOne.sending() || onceMany.sending() || onceChange.sending(),
    saving: one.isPending || many.isPending || change.isPending,
    reset() {
      one.reset();
      many.reset();
      change.reset();
    },
  };
}

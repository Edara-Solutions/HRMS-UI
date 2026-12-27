import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { companyLevelsQuery } from "@/features/company-level-picker";
import { companyOrganizationOperations as operations, requestCompanyOperation } from "@/shared/api";

import { type LevelMove, moveLevel } from "../model/level-order";
import type { Level } from "./company-levels";

/**
 * The Level list in the order the reader has asked for. Moves show at once and are sent one at a
 * time, so quick presses reach the server in order; its returned list replaces the guess. A refused
 * move drops the ones queued on top of it, which puts the saved order back. A move made while that
 * refusal is being reconciled is sent after it.
 */
export function useLevelOrder(
  userPublicId: string,
  saved: readonly Level[],
  /** `reread` says whether the list could be read again afterwards. */
  onFailed: (error: unknown, reread: boolean) => Promise<void>,
) {
  const queryClient = useQueryClient();
  const queue = useRef<LevelMove[]>([]);
  const sending = useRef(false);
  const [pending, setPending] = useState<readonly LevelMove[]>([]);
  const { queryKey } = companyLevelsQuery(userPublicId);

  function setQueue(next: LevelMove[]) {
    queue.current = next;
    setPending(next);
  }

  async function send() {
    if (sending.current) return;
    sending.current = true;
    try {
      let next = queue.current[0];
      while (next) {
        try {
          const list = await requestCompanyOperation(operations.moveLevel, {
            params: { levelPublicId: next.levelPublicId },
            body: { position: next.position },
          });
          // A read started before this move would otherwise put the old order back.
          await queryClient.cancelQueries({ queryKey });
          queryClient.setQueryData(queryKey, list);
          const sent = next;
          setQueue(queue.current.filter((move) => move !== sent));
        } catch (error) {
          // A move dropped while in flight belongs to a deleted level, so its refusal says nothing.
          if (queue.current.includes(next)) {
            setQueue([]);
            const reread = await queryClient
              .invalidateQueries({ queryKey }, { throwOnError: true })
              .then(
                () => true,
                () => false,
              );
            await onFailed(error, reread);
          }
        }
        next = queue.current[0];
      }
    } finally {
      sending.current = false;
    }
  }

  return {
    items: pending.reduce<readonly Level[]>(moveLevel, saved),
    settled: pending.length === 0,
    move(move: LevelMove) {
      setQueue([...queue.current, move]);
      void send();
    },
    drop(levelPublicId: string) {
      setQueue(queue.current.filter((move) => move.levelPublicId !== levelPublicId));
    },
  };
}

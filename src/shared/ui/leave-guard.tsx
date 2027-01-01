import { useBlocker } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { ConfirmDialog } from "@/shared/ui/confirm-dialog";

export interface LeaveGuardWords {
  title: string;
  description: string;
  confirm: string;
  stay: string;
  /** For leaving while a save is still running. */
  savingTitle: string;
  savingDescription: string;
  savingStay: string;
}

interface LeaveGuardProps {
  unsaved: () => boolean;
  saving: boolean;
  words: LeaveGuardWords;
  /** Let a change of the address on the same page through, as filtering keeps what was typed. */
  sameScreenPasses?: boolean;
}

/** Asks before a page with unsaved changes is left, by a link or by closing the tab. */
export function LeaveGuard({ unsaved, saving, words, sameScreenPasses }: LeaveGuardProps) {
  // Kept from when the question was asked, so its words do not change while it closes.
  const [aboutSave, setAboutSave] = useState(false);
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => {
      const ask = unsaved() && !(sameScreenPasses && current.pathname === next.pathname);
      if (ask) setAboutSave(saving);
      return ask;
    },
    enableBeforeUnload: unsaved,
    withResolver: true,
  });
  // A question about a running save is over once the save is.
  const moot = blocker.status === "blocked" && aboutSave && !saving;
  useEffect(() => {
    if (moot) blocker.reset?.();
  }, [moot, blocker]);
  return (
    <ConfirmDialog
      open={blocker.status === "blocked"}
      title={aboutSave ? words.savingTitle : words.title}
      description={aboutSave ? words.savingDescription : words.description}
      confirmLabel={words.confirm}
      cancelLabel={aboutSave ? words.savingStay : words.stay}
      onClose={() => blocker.reset?.()}
      onConfirm={() => blocker.proceed?.()}
    />
  );
}

import { withTabLock } from "@/shared/browser";

import { IDLE_POLL_INTERVAL_MS } from "./poll-cadence";

const soundKey = (identity: string) => `hrms-notification-sound:v1:${identity}`;
const watchKey = (identity: string) => `hrms-notification-watch:v1:${identity}`;

/** Two tabs' timers never land exactly one interval apart, so a turn comes up a little early. */
const TURN_MS = IDLE_POLL_INTERVAL_MS * 0.9;

/**
 * Lets one tab speak for all of them: every open tab finds the same arrival, and the first to
 * claim it plays the sound. Returns whether this tab is the first.
 */
export function claimArrivalSound(identity: string, newestCreatedAt: string) {
  return withTabLock(soundKey(identity), async () => {
    const claimedAt = localStorage.getItem(soundKey(identity));
    if (claimedAt && claimedAt >= newestCreatedAt) return false;

    localStorage.setItem(soundKey(identity), newestCreatedAt);
    return true;
  });
}

/** Tells the hidden tabs that a tab which can be heard has just looked. */
export function recordWatch(identity: string) {
  try {
    localStorage.setItem(watchKey(identity), String(Date.now()));
  } catch {
    // A full storage only means that more tabs look.
  }
}

/** Whether nobody has looked for a while. Keeps many hidden tabs to the traffic of one. */
export function isWatchDue(identity: string) {
  const elapsed = Date.now() - Number(localStorage.getItem(watchKey(identity)) ?? 0);
  const hasJustLooked = elapsed >= 0 && elapsed < TURN_MS;
  // An unreadable time, or one in the future after the clock is set back, counts as due.
  return !hasJustLooked;
}

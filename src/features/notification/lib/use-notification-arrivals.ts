import { useEffect, useEffectEvent } from "react";

import { fetchNotificationFeed, type NotificationFeedItem } from "../api/notification-transport";
import {
  planArrivalToast,
  recordPresentedNotifications,
  unpresentedNotifications,
  usePresentedNotifications,
} from "../model/notification-arrivals";
import { scopeKey, useNotificationScope } from "../model/notification-tier";
import { IDLE_POLL_INTERVAL_MS } from "../model/poll-cadence";
import { claimArrivalSound, isWatchDue, recordWatch } from "../model/tab-coordination";
import { type ToastRequest, useToastStore } from "../model/toast-store";
import { useNotificationPreference } from "../model/use-notification-preference";
import { canPlaySound, playNotificationSound } from "./notification-sound";

/** A browser left open must not stay signed in for good, so a hidden tab stops looking in time. */
const HIDDEN_WATCH_LIMIT_MS = 12 * 60 * 60 * 1000;

/**
 * Watches the feed while the panel is closed, plays a sound for arrivals and hands the
 * high-importance ones to the toaster. A baseline sweep on mount presents whatever the feed
 * already held, so only rows that land afterwards are candidates; ticks walk a `since` cursor.
 * A hidden tab that can be heard keeps watching, because that is when a sound helps most. Its card
 * waits for the reader to return, and only the newest waits, so coming back never bursts the
 * backlog.
 */
export function useNotificationArrivals() {
  const scope = useNotificationScope();
  const tier = scope?.tier ?? null;
  const identity = scope ? scopeKey(scope) : null;
  const showToast = useToastStore((state) => state.showToast);
  const { sound } = useNotificationPreference();

  // Browsers keep a page silent until someone presses something on it.
  const canBeHeard = useEffectEvent(() => sound !== "off" && canPlaySound());

  const soundArrivals = useEffectEvent(async (arrivals: readonly NotificationFeedItem[]) => {
    // A row seen on another device or tab has already been noticed.
    const unseen = arrivals.filter((item) => item.seenAt === null);
    const newest = unseen[0];

    if (sound === "off" || !tier || !identity || !newest) return;
    // A silent tab must not claim the arrival from one that can be heard.
    if (!canPlaySound() || !(await claimArrivalSound(identity, newest.createdAt))) return;

    playNotificationSound(sound, planArrivalToast(tier, unseen) ? "high" : "normal");
  });

  useEffect(() => {
    if (!tier || !identity) return;

    // A new identity starts with an empty ledger: what another identity saw is not its history.
    usePresentedNotifications.getState().adopt(identity);

    let disposed = false;
    let inFlight = false;
    let hasBaseline = false;
    let cursor: string | null = null;
    let hiddenSince = document.hidden ? Date.now() : null;
    let waitingToast: ToastRequest | null = null;

    const isHiddenWatchWanted = () =>
      canBeHeard() &&
      isWatchDue(identity) &&
      (hiddenSince === null || Date.now() - hiddenSince < HIDDEN_WATCH_LIMIT_MS);

    const poll = async () => {
      if (disposed || inFlight) return;
      if (document.hidden && !isHiddenWatchWanted()) return;

      inFlight = true;

      try {
        if (canBeHeard()) recordWatch(identity);
        const page = await fetchNotificationFeed(tier, cursor ? { since: cursor } : {});

        if (disposed) return;

        if (!hasBaseline) {
          // What the feed already held predates this watch and never announces.
          recordPresentedNotifications(page.items);
          cursor = page.items[0]?.createdAt ?? null;
          hasBaseline = true;
          return;
        }

        const arrivals = unpresentedNotifications(page.items);
        recordPresentedNotifications(page.items);

        if (page.items[0]) cursor = page.items[0].createdAt;

        const announcement = planArrivalToast(tier, arrivals);
        if (announcement && document.hidden) waitingToast = announcement;
        else if (announcement) showToast(announcement);

        // Last, so a sound that fails never costs the reader the card.
        await soundArrivals(arrivals);
      } catch {
        // The cursor stands; the next tick retries from where this one stalled.
      } finally {
        inFlight = false;
      }
    };

    const catchUp = () => void poll();
    const onVisibilityChange = () => {
      hiddenSince = document.hidden ? Date.now() : null;
      if (document.hidden) return;

      if (waitingToast) showToast(waitingToast);
      waitingToast = null;
      catchUp();
    };

    const timer = setInterval(catchUp, IDLE_POLL_INTERVAL_MS);
    window.addEventListener("focus", catchUp);
    document.addEventListener("visibilitychange", onVisibilityChange);
    catchUp();

    return () => {
      disposed = true;
      clearInterval(timer);
      window.removeEventListener("focus", catchUp);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [tier, identity, showToast]);
}

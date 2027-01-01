import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";

import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";

import {
  type AudienceName,
  AudienceSessionProvider,
  useCompanySession,
  usePlatformSession,
} from "@/shared/auth";
import { usePreferencesStore } from "@/shared/config";

import { companySessionFixture, platformSessionFixture } from "../../../test/audience-fixtures";
import { installAudio } from "../../../test/audio-mock";
import {
  notificationItem,
  notificationPage,
  notificationRow,
} from "../../../test/notification-fixtures";
import { operationNetwork } from "../../../test/operation-request-mock";
import {
  recordPresentedNotifications,
  usePresentedNotifications,
} from "../model/notification-arrivals";
import { NOTIFICATION_CATALOG } from "../model/notification-catalog";
import { IDLE_POLL_INTERVAL_MS } from "../model/poll-cadence";
import { claimArrivalSound } from "../model/tab-coordination";
import { useToastStore } from "../model/toast-store";
import { useNotificationArrivals } from "./use-notification-arrivals";

type Reply = unknown[] | "offline";

/** A settled row the watch predates; the newest row of each response sets the `since` cursor. */
const historyItem = () =>
  notificationItem(1, "2026-08-25T09:00:00.000Z", { typeKey: "company.user-joined" });

function item(n: number, typeKey: string, createdAt: string) {
  return notificationItem(n, createdAt, { typeKey });
}

/** Queues one reply per feed request, in order; the last reply repeats. */
function feedReplies(audience: AudienceName, ...replies: Reply[]) {
  const net = operationNetwork.install();
  let call = 0;
  net.on(`GET /api/v1/${audience}/notifications`, () => {
    const reply = replies[Math.min(call++, replies.length - 1)];
    if (reply === "offline") throw new TypeError("Failed to fetch");
    return { status: 200, body: notificationPage(reply ?? []) };
  });
  return net;
}

function sinceOf(net: ReturnType<typeof feedReplies>, call: number) {
  const input = net.calls[call]?.input;
  return typeof input === "object" && input !== null && "query" in input
    ? (input.query as { since?: string }).since
    : undefined;
}

/** Lets an in-flight poll finish so its ledger writes and announcements land inside act. */
async function settlePoll() {
  await act(async () => {
    for (let tick = 0; tick < 6; tick += 1) await Promise.resolve();
  });
}

/** Focus and visibility catch-ups share the interval's poll path, so an event stands in for a tick. */
async function focusTick() {
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
  });
  await settlePoll();
}

/** A tick one interval after the last, which is when a hidden tab may look again. */
async function nextIntervalTick() {
  vi.setSystemTime(Date.now() + IDLE_POLL_INTERVAL_MS);
  await focusTick();
}

function watch(audience: AudienceName = "company") {
  return renderHook(() => useNotificationArrivals(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <AudienceSessionProvider audience={audience}>{children}</AudienceSessionProvider>
    ),
  });
}

describe("useNotificationArrivals", () => {
  let audio: ReturnType<typeof installAudio>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-08-25T12:00:00Z") });
    audio = installAudio();
    useCompanySession.getState().setSession(companySessionFixture());
  });

  afterEach(() => {
    // The mounted watcher re-renders on these resets, so the teardown runs inside act.
    act(() => {
      useCompanySession.getState().clearSession();
      usePlatformSession.getState().clearSession();
      useToastStore.setState({ toasts: [], earlierCount: 0 });
      usePresentedNotifications.getState().clear();
      usePreferencesStore.setState({ scopes: {} });
    });
    audio.remove();
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
  });

  it("presents the feed's existing rows on mount without announcing any of them", async () => {
    const net = feedReplies("company", [
      item(7, "company.role-assigned", "2026-08-25T08:00:00.000Z"),
      historyItem(),
    ]);

    watch();
    await settlePoll();

    expect(sinceOf(net, 0)).toBeUndefined();
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it("announces a high-importance arrival from the next tick at the cursor", async () => {
    const net = feedReplies(
      "company",
      [historyItem()],
      [item(2, "company.role-assigned", "2026-08-25T09:30:00.000Z")],
    );

    watch();
    await settlePoll();
    await focusTick();

    expect(sinceOf(net, 1)).toBe("2026-08-25T09:00:00.000Z");
    expect(useToastStore.getState().toasts[0]?.typeKey).toBe("company.role-assigned");
  });

  it("announces a new Lead on the Platform audience only", async () => {
    act(() => {
      useCompanySession.getState().clearSession();
      usePlatformSession.getState().setSession(platformSessionFixture());
    });
    feedReplies(
      "platform",
      [historyItem()],
      [item(2, "platform.lead-created", "2026-08-25T09:30:00.000Z")],
    );

    watch("platform");
    await settlePoll();
    await focusTick();

    expect(useToastStore.getState().toasts[0]).toMatchObject({
      tier: "platform",
      typeKey: "platform.lead-created",
    });
  });

  it("never toasts another audience's or an unknown type", async () => {
    feedReplies(
      "company",
      [historyItem()],
      [
        item(3, "platform.lead-created", "2026-08-25T09:45:00.000Z"),
        item(2, "company.unknown-type", "2026-08-25T09:30:00.000Z"),
      ],
    );

    watch();
    await settlePoll();
    await focusTick();

    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it("lets a normal-importance arrival wait in the bell", async () => {
    const net = feedReplies(
      "company",
      [historyItem()],
      [item(2, "company.user-joined", "2026-08-25T09:30:00.000Z")],
    );

    watch();
    await settlePoll();
    await focusTick();

    expect(net.count("GET /api/v1/company/notifications")).toBe(2);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it("announces one card for a batch that lands at once, not the whole backlog", async () => {
    feedReplies(
      "company",
      [historyItem()],
      [
        item(4, "company.role-assigned", "2026-08-25T10:00:00.000Z"),
        item(3, "company.subscription-changed", "2026-08-25T09:45:00.000Z"),
        item(2, "company.user-joined", "2026-08-25T09:30:00.000Z"),
      ],
    );

    watch();
    await settlePoll();
    await focusTick();

    expect(useToastStore.getState().toasts).toHaveLength(1);
    expect(useToastStore.getState().toasts[0]?.typeKey).toBe("company.role-assigned");
  });

  it("never announces the same public ID twice across ticks", async () => {
    const arrival = item(2, "company.role-assigned", "2026-08-25T09:30:00.000Z");
    feedReplies("company", [historyItem()], [arrival], [arrival]);

    watch();
    await settlePoll();
    await focusTick();
    await focusTick();

    expect(useToastStore.getState().toasts).toHaveLength(1);
  });

  it("keeps the cursor through a failed tick and announces once it recovers", async () => {
    const net = feedReplies("company", [historyItem()], "offline", [
      item(2, "company.role-assigned", "2026-08-25T09:30:00.000Z"),
    ]);

    watch();
    await settlePoll();
    await focusTick();
    await focusTick();

    expect(sinceOf(net, 2)).toBe("2026-08-25T09:00:00.000Z");
    expect(useToastStore.getState().toasts).toHaveLength(1);
  });

  /**
   * @given The tab is hidden and two important notifications arrive one after the other.
   * @when The reader returns to the tab.
   * @then Each arrival has played once and only the newest card shows.
   */
  it("keeps watching while the tab is hidden and shows the newest card on return", async () => {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    feedReplies(
      "company",
      [historyItem()],
      [item(2, "company.role-assigned", "2026-08-25T09:30:00.000Z")],
      [item(3, "company.subscription-changed", "2026-08-25T09:45:00.000Z")],
      [],
    );

    watch();
    await settlePoll();
    await nextIntervalTick();
    await nextIntervalTick();
    expect(audio.plays()).toBe(2);
    expect(useToastStore.getState().toasts).toHaveLength(0);

    hidden.mockRestore();
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await settlePoll();

    expect(useToastStore.getState().toasts.map((toast) => toast.typeKey)).toEqual([
      "company.subscription-changed",
    ]);
    expect(audio.plays()).toBe(2);
  });

  /**
   * @given The feed already holds a notification when the watch starts.
   * @when Two more arrive together.
   * @then One sound plays for both, and none for the earlier one.
   */
  it("plays one sound for a batch, and none for what the feed already held", async () => {
    feedReplies(
      "company",
      [historyItem()],
      [
        item(3, "company.user-joined", "2026-08-25T09:45:00.000Z"),
        item(2, "company.user-joined", "2026-08-25T09:30:00.000Z"),
      ],
    );

    watch();
    await settlePoll();
    expect(audio.plays()).toBe(0);

    await focusTick();
    expect(audio.plays()).toBe(1);
  });

  /**
   * @given A notification was already seen on another device.
   * @when This tab finds it.
   * @then No sound plays.
   */
  it("stays silent for a row already seen elsewhere", async () => {
    feedReplies(
      "company",
      [historyItem()],
      [
        notificationItem(2, "2026-08-25T09:30:00.000Z", {
          typeKey: "company.user-joined",
          seenAt: "2026-08-25T09:31:00.000Z",
        }),
      ],
    );

    watch();
    await settlePoll();
    await focusTick();

    expect(audio.plays()).toBe(0);
  });

  /**
   * @given Two tabs are open for the same person.
   * @when Both find the same new notification.
   * @then Only one of them plays.
   */
  it("plays once when several tabs find the same arrival", async () => {
    const arrival = item(2, "company.user-joined", "2026-08-25T09:30:00.000Z");
    feedReplies("company", [historyItem()], [arrival]);
    watch();
    await settlePoll();
    await focusTick();

    // A second tab has its own ledger, so only the shared claim can keep it quiet.
    act(() => usePresentedNotifications.getState().clear());
    await focusTick();

    expect(audio.plays()).toBe(1);
  });

  /**
   * @given The browser keeps this tab silent.
   * @when A notification arrives.
   * @then This tab does not claim it, so another tab still can.
   */
  it("leaves the arrival to another tab when this one may not play", async () => {
    audio.remove();
    audio = installAudio({ pressed: false });
    feedReplies(
      "company",
      [historyItem()],
      [item(2, "company.user-joined", "2026-08-25T09:30:00.000Z")],
    );

    watch();
    await settlePoll();
    await focusTick();

    expect(audio.plays()).toBe(0);
    expect(
      await claimArrivalSound(
        `company:${companySessionFixture().user.publicId}`,
        "2026-08-25T09:30:00.000Z",
      ),
    ).toBe(true);
  });

  /**
   * @given A Company tab and a Platform tab are open in one browser.
   * @when Each claims its own arrival.
   * @then A second Company tab still finds the Company one claimed.
   */
  it("claims per person, so an open Platform tab does not make a Company sound play twice", async () => {
    const company = `company:${companySessionFixture().user.publicId}`;

    expect(await claimArrivalSound(company, "2026-08-25T09:30:00.000Z")).toBe(true);
    expect(await claimArrivalSound("platform:someone", "2026-08-25T09:31:00.000Z")).toBe(true);
    expect(await claimArrivalSound(company, "2026-08-25T09:30:00.000Z")).toBe(false);
  });

  /**
   * @given The feed is empty when the watch starts.
   * @when The first notification arrives.
   * @then It plays and shows its card.
   */
  it("announces the first notification a person ever receives", async () => {
    const net = feedReplies(
      "company",
      [],
      [item(2, "company.role-assigned", "2026-08-25T09:30:00.000Z")],
    );

    watch();
    await settlePoll();
    await focusTick();

    expect(sinceOf(net, 1)).toBeUndefined();
    expect(audio.plays()).toBe(1);
    expect(useToastStore.getState().toasts).toHaveLength(1);
  });

  /**
   * @given The browser cannot play audio.
   * @when An important notification arrives.
   * @then Its card still shows.
   */
  it("still shows the card when the sound fails", async () => {
    vi.stubGlobal("AudioContext", undefined);
    feedReplies(
      "company",
      [historyItem()],
      [item(2, "company.role-assigned", "2026-08-25T09:30:00.000Z")],
    );

    watch();
    await settlePoll();
    await focusTick();

    expect(useToastStore.getState().toasts).toHaveLength(1);
  });

  /**
   * @given A hidden tab has just looked.
   * @when Another tab's timer comes up within the same interval.
   * @then No second request is sent until the next interval.
   */
  it("lets only one hidden tab look in each interval", async () => {
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const net = feedReplies("company", [historyItem()], []);

    watch();
    await settlePoll();
    await nextIntervalTick();
    // Another tab's timer comes up a moment later.
    await focusTick();
    expect(net.count("GET /api/v1/company/notifications")).toBe(2);

    await nextIntervalTick();
    expect(net.count("GET /api/v1/company/notifications")).toBe(3);
  });

  /**
   * @given The stored time of the last look is not a number.
   * @when A hidden tab checks whether it may look.
   * @then It looks.
   */
  it("keeps looking when the stored time of the last look is unreadable", async () => {
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    localStorage.setItem(
      `hrms-notification-watch:v1:company:${companySessionFixture().user.publicId}`,
      "garbage",
    );
    const net = feedReplies("company", [historyItem()]);

    watch();
    await settlePoll();

    expect(net.count("GET /api/v1/company/notifications")).toBe(1);
  });

  /**
   * @given A hidden tab was never pressed, so the browser keeps it silent.
   * @when Its timer comes up.
   * @then It sends no request.
   */
  it("does not look from a hidden tab that cannot be heard", async () => {
    audio.remove();
    audio = installAudio({ pressed: false });
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const net = feedReplies("company", [historyItem()]);

    watch();
    await settlePoll();
    await nextIntervalTick();

    expect(net.count("GET /api/v1/company/notifications")).toBe(0);
  });

  /**
   * @given A tab has been hidden for twelve hours.
   * @when Its timer comes up, and later the reader returns.
   * @then It sends nothing while hidden and looks again on return.
   */
  it("stops looking from a tab left hidden for half a day, until the reader returns", async () => {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const net = feedReplies("company", [historyItem()], []);
    watch();
    await settlePoll();

    vi.setSystemTime(Date.now() + 12 * 60 * 60 * 1000);
    await focusTick();
    expect(net.count("GET /api/v1/company/notifications")).toBe(1);

    hidden.mockReturnValue(false);
    await focusTick();
    expect(net.count("GET /api/v1/company/notifications")).toBe(2);
  });

  /**
   * @given The reader chose No sound.
   * @when An important notification arrives.
   * @then Its card shows without a sound.
   */
  it("stays silent once the reader turns the sound off", async () => {
    usePreferencesStore
      .getState()
      .setPresentation(`company:${companySessionFixture().user.publicId}`, {
        notificationSound: "off",
      });
    feedReplies(
      "company",
      [historyItem()],
      [item(2, "company.role-assigned", "2026-08-25T09:30:00.000Z")],
    );

    watch();
    await settlePoll();
    await focusTick();

    expect(audio.plays()).toBe(0);
    expect(useToastStore.getState().toasts).toHaveLength(1);
  });

  it("does not announce what the panel has already presented", async () => {
    recordPresentedNotifications([
      notificationRow(2, "company.role-assigned", "2026-08-25T09:30:00.000Z"),
    ]);
    const net = feedReplies(
      "company",
      [historyItem()],
      [item(2, "company.role-assigned", "2026-08-25T09:30:00.000Z")],
    );

    watch();
    await settlePoll();
    await focusTick();

    expect(net.count("GET /api/v1/company/notifications")).toBe(2);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });
});

/** Every notice that leads to a schedule, and any named like one, so a new type is held too. */
const scheduleTypes = [...NOTIFICATION_CATALOG]
  .filter(
    ([typeKey, entry]) =>
      /^company\.(shift|holiday|day-|schedule|report)/.test(typeKey) ||
      ["/company/me/schedule", "/company/me/team-schedule"].includes(
        entry.route?.(null, {})?.to ?? "",
      ),
  )
  .map(([typeKey]) => typeKey);

describe("schedule notice sound", () => {
  let audio: ReturnType<typeof installAudio>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-08-25T12:00:00Z") });
    audio = installAudio();
    useCompanySession.getState().setSession(companySessionFixture());
  });

  afterEach(() => {
    act(() => {
      useCompanySession.getState().clearSession();
      useToastStore.setState({ toasts: [], earlierCount: 0 });
      usePresentedNotifications.getState().clear();
    });
    audio.remove();
    vi.useRealTimers();
    localStorage.clear();
  });

  /**
   * @given Each schedule notice in the catalogue.
   * @when It arrives while the panel is closed.
   * @then It is heard.
   */
  it.each(scheduleTypes)("sounds when %s arrives", async (typeKey) => {
    feedReplies(
      "company",
      [historyItem()],
      [item(2, typeKey, "2026-08-25T09:30:00.000Z"), historyItem()],
    );

    watch();
    await settlePoll();
    await focusTick();

    expect(audio.plays()).toBe(1);
  });

  /**
   * @given The catalogue's schedule notices.
   * @when They are gathered for the sound check.
   * @then None of the known ones is left out.
   */
  it("covers every kind of schedule notice", () => {
    expect(scheduleTypes.length).toBeGreaterThanOrEqual(14);
  });
});

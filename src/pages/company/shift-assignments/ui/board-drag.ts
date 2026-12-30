import { daysBetween } from "@/shared/lib/date-edge";

import type { ScheduledPerson } from "../model/assignment";
import type { Bar } from "../model/board-layout";
import {
  dayAtPoint,
  earliestFor,
  type Grip,
  liftable,
  shifted,
  type Stretch,
} from "../model/board-move";

export type Why = "past" | "hire" | "started" | "read";

export interface Scene {
  people: readonly ScheduledPerson[];
  barsOf: (person: ScheduledPerson) => Bar[];
  days: readonly string[];
  readOnly: boolean;
  /** A phone only reads and taps. */
  noDrag: boolean;
  /** The words beside the pointer. */
  label: (stretch: Stretch, bar: Bar | undefined, why: Why | null) => string;
  say: (why: Why) => void;
  onSelect: (person: ScheduledPerson, from: string, to: string) => void;
  onMove: (person: ScheduledPerson, bar: Bar, stretch: Stretch) => void;
}

interface Press {
  pointer: number;
  person: ScheduledPerson;
  track: HTMLElement;
  day: number;
  mode: Grip | "select";
  bar?: Bar;
  why: Why | null;
  x: number;
  y: number;
  startX: number;
  startY: number;
  active: boolean;
  at: number;
}

/** How near a bar's last edge a press takes the last day. */
const EDGE = 10;
const HOLD_MS = 350;
const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const isRtl = () => document.documentElement.dir === "rtl";

function dayOf(box: DOMRect, x: number, count: number) {
  return dayAtPoint(x, box, box.width / count, count, isRtl());
}

/** What a press on this day of a row would pick up. */
function grip(scene: Scene, person: ScheduledPerson, track: HTMLElement, x: number) {
  const box = track.getBoundingClientRect();
  const day = dayOf(box, x, scene.days.length);
  const width = box.width / scene.days.length;
  const from = isRtl() ? box.right - x : x - box.left;
  const bar = scene
    .barsOf(person)
    .find((item) => day >= item.offset && day < item.offset + item.length);
  const date = scene.days[day] as string;
  if (scene.readOnly) return { day, bar, mode: "select" as const, why: "read" as const };
  if (bar?.assignment) {
    const lifts = liftable(bar.assignment, person.today);
    if (lifts.end && bar.ends && Math.abs((bar.offset + bar.length) * width - from) <= EDGE)
      return { day, bar, mode: "end" as const, why: null };
    if (lifts.move) return { day, bar, mode: "move" as const, why: null };
  }
  const why: Why | null =
    date < earliestFor(person)
      ? date < person.today
        ? "past"
        : "hire"
      : bar?.assignment?.state === "ACTIVE"
        ? "started"
        : null;
  return { day, bar, mode: "select" as const, why };
}

/** The pointer's shape while a drag is on. */
const held = {
  select: "cursor-cell",
  move: "cursor-grabbing",
  end: "cursor-ew-resize",
  refused: "cursor-not-allowed",
};

function piece(parent: HTMLElement, className: string) {
  const element = document.createElement("div");
  element.className = className;
  parent.append(element);
  return element;
}

/**
 * Dragging, drawn straight onto the page: React hears of it only at the drop. While a drag is on,
 * only transforms of the shape and of its words change.
 */
export function createBoardDrag(scroller: HTMLElement, scene: () => Scene) {
  let press: Press | undefined;
  let shape:
    { root: HTMLElement; fill: HTMLElement; edge: HTMLElement; label: HTMLElement } | undefined;
  let hand: HTMLElement | undefined;
  let frame = 0;
  let hold = 0;
  /** A touch let go where it began, to be chosen by the click that follows it. */
  let tapped: Press | undefined;
  /** A touch dropped a drag, so the click its lifting finger brings is not wanted. */
  let dropped = false;
  /** Read before anything is written, and again only after a scroll or a resize. */
  let boxes: { track: DOMRect; scroller: DOMRect; names: number; width: number; height: number };
  let stale = false;
  let ticked = 0;
  const sizes = new Map<string, { width: number; height: number }>();

  function measure(on: Press) {
    stale = false;
    boxes = {
      track: on.track.getBoundingClientRect(),
      scroller: scroller.getBoundingClientRect(),
      names: scroller.querySelector<HTMLElement>('[role="columnheader"]')?.offsetWidth ?? 0,
      width: window.innerWidth,
      height: window.innerHeight,
    };
  }

  function hide() {
    shape?.root.remove();
    shape?.label.remove();
    shape = undefined;
  }

  function show(on: Press) {
    hide();
    const root = piece(on.track, "pointer-events-none absolute start-0 top-1 z-30 h-9");
    root.dataset.ghost = "";
    const fill = piece(
      root,
      "absolute start-0 top-0 h-9 w-px origin-left rtl:origin-right bg-[color-mix(in_srgb,var(--color-primary)_35%,transparent)]",
    );
    const edge = piece(root, "absolute start-0 top-0 h-9 w-1 bg-[var(--color-primary)]");
    const label = piece(
      document.body,
      "pointer-events-none fixed start-auto top-0 left-0 z-50 max-w-72 rounded-[var(--radius-md)] bg-[var(--color-text)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-surface)] shadow-[var(--shadow-md)]",
    );
    label.dataset.dragLabel = "";
    shape = { root, fill, edge, label };
  }

  /** What the drag means with the pointer on this day. */
  function meaning(on: Press) {
    const { days } = scene();
    if (on.mode === "select") {
      const earliest = earliestFor(on.person);
      const [a, b] = [days[on.day] as string, days[on.at] as string].sort() as [string, string];
      const from = a < earliest ? earliest : a;
      return { from, to: b < from ? from : b, blocked: a < earliest };
    }
    const bar = on.bar as Bar;
    const origin = bar.assignment as NonNullable<Bar["assignment"]>;
    return shifted(
      { from: origin.startsOn, to: origin.endsOn },
      on.mode,
      on.at - on.day,
      earliestFor(on.person),
      bar.to,
    );
  }

  function draw(on: Press) {
    if (!shape) return;
    const { days } = scene();
    const stretch = meaning(on);
    const width = boxes.track.width / days.length;
    const first = Math.max(0, daysBetween(days[0] as string, stretch.from));
    const end = stretch.to
      ? Math.min(days.length, daysBetween(days[0] as string, stretch.to) + 1)
      : days.length;
    const length = Math.max(end - first, 1) * width;
    const sign = isRtl() ? -1 : 1;
    shape.root.style.transform = `translateX(${sign * first * width}px)`;
    shape.fill.style.transform = `scaleX(${length})`;
    shape.edge.style.transform = `translateX(${sign * (length - 4)}px)`;
    shape.label.textContent = scene().label(stretch, on.bar, on.why);
  }

  function follow(on: Press) {
    if (!shape) return;
    const words = shape.label.textContent ?? "";
    let size = sizes.get(words);
    if (!size) {
      size = { width: shape.label.offsetWidth, height: shape.label.offsetHeight };
      sizes.set(words, size);
    }
    let x = isRtl() ? on.x - size.width - 16 : on.x + 16;
    if (x + size.width > boxes.width - 8) x = on.x - size.width - 16;
    if (x < 8) x = on.x + 16;
    const y = Math.min(on.y + 20, boxes.height - size.height - 8);
    shape.label.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
  }

  /** Scrolls while the pointer is near a side, faster the nearer, at one pace on any screen. */
  function autoScroll(on: Press, elapsed: number) {
    const { scroller: box, names } = boxes;
    const zone = 48;
    const left = box.left + (isRtl() ? 0 : names);
    const right = box.right - (isRtl() ? names : 0);
    const pull = (distance: number) => Math.min(1, Math.max(0, (zone - distance) / zone));
    const speed = pull(right - on.x) - pull(on.x - left);
    // Sixteen pixels in a sixtieth of a second.
    if (speed) scroller.scrollLeft += speed * elapsed * 0.96;
  }

  function tick(now: number) {
    const on = press;
    if (!on?.active) return;
    if (stale) measure(on);
    const at = dayOf(boxes.track, on.x, scene().days.length);
    // A long frame does not throw the board sideways.
    autoScroll(on, ticked ? Math.min(now - ticked, 50) : 16);
    ticked = now;
    if (at !== on.at) {
      on.at = at;
      draw(on);
    }
    follow(on);
    frame = requestAnimationFrame(tick);
  }

  function activate() {
    const on = press;
    if (!on || on.active) return;
    on.active = true;
    // A captured pointer takes the shape of its holder. A small holder of its own means the
    // board's thousands of elements are not restyled to change it.
    hand = piece(
      scroller,
      `absolute start-0 top-0 size-px ${held[on.why && on.why !== "started" ? "refused" : on.mode]}`,
    );
    hand.setPointerCapture?.(on.pointer);
    measure(on);
    ticked = 0;
    sizes.clear();
    show(on);
    if (scene().barsOf(on.person).length && on.mode !== "select")
      scroller
        .querySelector<HTMLElement>(`[data-bar="${on.bar?.assignment?.publicId}"]`)
        ?.classList.add("opacity-35");
    draw(on);
    follow(on);
    frame = requestAnimationFrame(tick);
  }

  /** Lets go of everything a press set up. `back` glides the shape to where it came from. */
  function finish(back = false) {
    const done = press;
    press = undefined;
    window.clearTimeout(hold);
    cancelAnimationFrame(frame);
    if (!done?.active) return;
    hand?.remove();
    scroller
      .querySelector(`[data-bar="${done.bar?.assignment?.publicId}"]`)
      ?.classList.remove("opacity-35");
    const root = shape?.root;
    if (back && root?.animate && done.mode !== "select" && !still()) {
      shape?.label.remove();
      const from = root.style.transform;
      done.at = done.day;
      draw(done);
      const gliding = shape;
      const glide = root.animate([{ transform: from }, { transform: root.style.transform }], {
        duration: 160,
        easing: "cubic-bezier(0.23, 1, 0.32, 1)",
      });
      glide.onfinish = () => {
        // Not the shape of a drag begun since.
        if (shape === gliding) hide();
      };
    } else hide();
  }

  function drop(on: Press) {
    const { say, onSelect, onMove } = scene();
    const stretch = meaning(on);
    if (on.why && on.why !== "started") {
      say(on.why);
      finish(true);
      return;
    }
    if (on.mode === "select") {
      finish();
      onSelect(on.person, stretch.from, stretch.to ?? stretch.from);
      return;
    }
    const bar = on.bar as Bar;
    const unchanged =
      stretch.from === bar.assignment?.startsOn && stretch.to === bar.assignment.endsOn;
    finish(unchanged);
    if (!unchanged) onMove(on.person, bar, stretch);
  }

  /** A press let go where it began is a choice of that day. */
  function choose(on: Press) {
    const date = scene().days[on.day] as string;
    if (on.why && on.why !== "started") scene().say(on.why);
    else scene().onSelect(on.person, date, date);
  }

  const listeners = {
    pointerdown(event: PointerEvent) {
      if (press || event.button !== 0) return;
      tapped = undefined;
      dropped = false;
      const track =
        event.target instanceof Element ? event.target.closest<HTMLElement>("[data-row]") : null;
      if (!track) return;
      const person = scene().people[Number(track.dataset.row)];
      if (!person) return;
      const found = grip(scene(), person, track, event.clientX);
      press = {
        ...found,
        pointer: event.pointerId,
        person,
        track,
        x: event.clientX,
        y: event.clientY,
        startX: event.clientX,
        startY: event.clientY,
        active: false,
        at: found.day,
      };
      if (event.pointerType === "touch") {
        // A finger scrolls the board; holding still first picks it up.
        if (!scene().noDrag)
          hold = window.setTimeout(() => {
            if (!press) return;
            activate();
            navigator.vibrate?.(10);
          }, HOLD_MS);
        return;
      }
      event.preventDefault();
    },
    pointermove(event: PointerEvent) {
      if (!press) {
        if (event.pointerType !== "touch") hover(event);
        return;
      }
      if (event.pointerId !== press.pointer) return;
      // Let go outside the board, where nothing told it so.
      if (event.pointerType !== "touch" && event.buttons === 0) {
        finish();
        return;
      }
      press.x = event.clientX;
      press.y = event.clientY;
      if (press.active) return;
      const far = Math.hypot(press.x - press.startX, press.y - press.startY);
      if (event.pointerType === "touch") {
        if (far > 8) finish();
      } else if (far > 4 && !scene().noDrag) {
        activate();
      }
    },
    pointerup(event: PointerEvent) {
      const on = press;
      if (!on || event.pointerId !== on.pointer) return;
      if (on.active) {
        on.at = dayOf(on.track.getBoundingClientRect(), event.clientX, scene().days.length);
        dropped = event.pointerType === "touch";
        drop(on);
        return;
      }
      finish();
      if (Math.abs(event.clientX - on.startX) > 8) return;
      // A form opened now would be what the finger's click lands on.
      if (event.pointerType === "touch") tapped = on;
      else choose(on);
    },
    click() {
      const on = tapped;
      tapped = undefined;
      if (on) choose(on);
    },
    pointercancel: () => finish(),
  };

  function hover(event: PointerEvent) {
    const track =
      event.target instanceof Element ? event.target.closest<HTMLElement>("[data-row]") : null;
    const person = track && scene().people[Number(track.dataset.row)];
    if (!track || !person) return;
    const found = grip(scene(), person, track, event.clientX);
    track.dataset.hover = found.why && found.why !== "started" ? "refused" : found.mode;
  }

  function escape(event: KeyboardEvent) {
    if (event.key !== "Escape" || !press?.active) return;
    event.preventDefault();
    event.stopPropagation();
    finish(true);
  }
  const blur = () => finish();
  const moved = () => {
    stale = true;
  };
  const holdStill = (event: TouchEvent) => {
    if (press?.active) event.preventDefault();
  };

  const lifted = (event: TouchEvent) => {
    // The form just opened may cover the page, where that click would land on it.
    if (dropped) event.preventDefault();
    dropped = false;
  };

  for (const [type, listener] of Object.entries(listeners))
    scroller.addEventListener(type, listener as EventListener);
  scroller.addEventListener("touchmove", holdStill, { passive: false });
  scroller.addEventListener("touchend", lifted, { passive: false });
  window.addEventListener("keydown", escape, true);
  window.addEventListener("blur", blur);
  window.addEventListener("scroll", moved, true);
  window.addEventListener("resize", moved);

  return {
    /** The people or the days changed under the drag. */
    cancel: () => finish(),
    destroy() {
      finish();
      hide();
      for (const [type, listener] of Object.entries(listeners))
        scroller.removeEventListener(type, listener as EventListener);
      scroller.removeEventListener("touchmove", holdStill);
      scroller.removeEventListener("touchend", lifted);
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", blur);
      window.removeEventListener("scroll", moved, true);
      window.removeEventListener("resize", moved);
    },
  };
}

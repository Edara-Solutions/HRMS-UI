import { describe, expect, it } from "bun:test";

import {
  asideOffsets,
  clampCarried,
  cssMilliseconds,
  dragPosition,
  edgeScrollSpeed,
} from "./level-drag";

// A short row, a tall one and another short one, as phone cards can be.
const rows = [
  { top: 0, height: 40 },
  { top: 40, height: 100 },
  { top: 140, height: 40 },
];

describe("Level drag geometry", () => {
  /**
   * @given Rows of different heights and one of them carried.
   * @when Its top passes half of a neighbour, in either direction.
   * @then It takes that neighbour's position, and not before.
   */
  it.each([
    [0, 0, 1],
    [0, 49, 1],
    [0, 51, 2],
    [0, 121, 3],
    [2, 140, 3],
    [2, 91, 3],
    [2, 89, 2],
    [2, 19, 1],
    [1, 40, 2],
    [1, 19, 1],
    [1, 61, 3],
  ])("places row %i with its top at %i in position %i", (from, top, position) => {
    expect(dragPosition(rows, from, top)).toBe(position);
  });

  /**
   * @given A carried row pulled beyond the list.
   * @when Its travel is limited.
   * @then It stops at the first and the last place, which it can reach.
   */
  it("keeps the carried row inside the list", () => {
    expect(clampCarried(rows, 1, -500)).toBe(-40);
    expect(clampCarried(rows, 1, 500)).toBe(40);
    expect(clampCarried(rows, 0, 25)).toBe(25);
    expect(dragPosition(rows, 0, clampCarried(rows, 0, 500))).toBe(3);
    expect(dragPosition(rows, 2, 140 + clampCarried(rows, 2, -500))).toBe(1);
  });

  /**
   * @given A carried row bound for another position.
   * @when The other rows make room.
   * @then Those between move by its height and the rest stay.
   */
  it("moves the rows between aside by the carried height", () => {
    expect(asideOffsets(rows, 0, 3)).toEqual([0, -40, -40]);
    expect(asideOffsets(rows, 2, 1)).toEqual([40, 40, 0]);
    expect(asideOffsets(rows, 1, 2)).toEqual([0, 0, 0]);
  });

  /**
   * @given A motion token as written, or as a production build shortens it.
   * @when It is read for an animation.
   * @then Both give milliseconds, and an absent token gives nothing.
   */
  it.each([
    ["180ms", 180],
    [" .18s ", 180],
    ["1s", 1000],
    ["", undefined],
  ])("reads %p as %p milliseconds", (time, milliseconds) => {
    expect(cssMilliseconds(time)).toBe(milliseconds);
  });

  /**
   * @given A scrolling area.
   * @when The pointer is inside it, near an edge or beyond one.
   * @then The speed grows towards the edge and is limited beyond it.
   */
  it("scrolls faster nearer an edge", () => {
    const area = { top: 100, bottom: 700 };
    expect(edgeScrollSpeed(400, area)).toBe(0);
    expect(edgeScrollSpeed(132, area)).toBe(-450);
    expect(edgeScrollSpeed(668, area)).toBe(450);
    expect(edgeScrollSpeed(0, area)).toBe(-900);
    expect(edgeScrollSpeed(900, area)).toBe(900);
  });
});

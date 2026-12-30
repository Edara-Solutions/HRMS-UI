import { describe, expect, it } from "bun:test";

import { scheduledPerson, shiftIds } from "../../../../test/shift-assignment-fixtures";
import { readDraft } from "./assignment";
import {
  arrowStep,
  dayAtPoint,
  earliestFor,
  liftable,
  movedDraft,
  selectedDraft,
  shifted,
} from "./board-move";

const today = "2026-12-29";
const assignment = (patch = {}) => ({
  publicId: "0e555555-5555-4555-8555-555555555552",
  shiftPublicId: shiftIds.night,
  shiftName: "Night",
  shiftNameLanguage: "en" as const,
  shiftSecondName: null,
  startsOn: "2027-01-03",
  endsOn: "2027-01-09" as string | null,
  cycleStartsOn: null as string | null,
  state: "SCHEDULED" as "SCHEDULED" | "ACTIVE" | "ENDED",
  cancelledAt: null,
  ...patch,
});

describe("What can be picked up", () => {
  /**
   * @given Assignments planned, started today, started earlier and ended.
   * @when It is asked what can be done to each.
   * @then Only a planned one moves; a planned one or one begun today takes another last day.
   */
  it("moves planned Shifts only", () => {
    const planned = assignment();
    const begunToday = assignment({ startsOn: today, state: "ACTIVE" });
    const begun = assignment({ startsOn: "2026-12-01", state: "ACTIVE" });

    expect(liftable(planned, today)).toEqual({ move: true, end: true });
    expect(liftable(begunToday, today)).toEqual({ move: false, end: true });
    expect(liftable(begun, today)).toEqual({ move: false, end: false });
    expect(liftable(assignment({ state: "ENDED" }), today)).toEqual({ move: false, end: false });
  });

  /**
   * @given Someone hired after today.
   * @when The earliest day for them is asked.
   * @then It is their hire date.
   */
  it("starts no sooner than today or the hire date", () => {
    expect(earliestFor(scheduledPerson())).toBe(today);
    expect(earliestFor(scheduledPerson({ hireDate: "2027-02-01" }))).toBe("2027-02-01");
  });
});

describe("Where a drag ends", () => {
  const origin = { from: "2027-01-03", to: "2027-01-09" };

  /**
   * @given A planned week.
   * @when It is moved, moved past today, and stretched or shortened.
   * @then It keeps its length, stops at the limit, and never ends before it starts.
   */
  it("keeps the length when moved and stops at the limits", () => {
    expect(shifted(origin, "move", 2, today)).toEqual({
      from: "2027-01-05",
      to: "2027-01-11",
      blocked: false,
    });
    expect(shifted(origin, "move", -10, today)).toEqual({
      from: today,
      to: "2027-01-04",
      blocked: true,
    });
    expect(shifted(origin, "end", -30, today)).toEqual({
      from: origin.from,
      to: origin.from,
      blocked: true,
    });
    expect(shifted({ from: origin.from, to: null }, "move", 1, today).to).toBeNull();
    expect(shifted({ from: origin.from, to: null }, "end", 1, today, "2027-01-09").to).toBe(
      "2027-01-10",
    );
  });

  /**
   * @given A planned Rotation.
   * @when It is moved two days and the form is filled from it.
   * @then The request names the one it replaces and moves the cycle start with it.
   */
  it("names what it replaces and carries the cycle along", () => {
    const planned = assignment({ cycleStartsOn: "2027-01-01" });

    const draft = movedDraft(planned, { from: "2027-01-05", to: "2027-01-11" });

    expect(readDraft(draft, today).body).toEqual({
      shiftPublicId: shiftIds.night,
      startsOn: "2027-01-05",
      endsOn: "2027-01-11",
      replacesPublicId: planned.publicId,
      cycleStartsOn: "2027-01-03",
    });
    expect(readDraft({ ...draft, shiftPublicId: shiftIds.office }, today).body).not.toHaveProperty(
      "cycleStartsOn",
    );
  });

  /**
   * @given One day, and several days, chosen on an empty stretch.
   * @when The form is filled from them.
   * @then One day starts a Shift from it, and several make a temporary one.
   */
  it("fills the dates from the days chosen", () => {
    expect(selectedDraft("2027-01-03", "2027-01-03").when).toEqual({
      kind: "date",
      from: "2027-01-03",
    });
    expect(selectedDraft("2027-01-05", "2027-01-03").when).toEqual({
      kind: "while",
      from: "2027-01-03",
      to: "2027-01-05",
    });
  });
});

describe("Mirroring", () => {
  /**
   * @given A track 140 wide holding 14 days.
   * @when A point is read in each direction.
   * @then The days are counted from the side the reading starts on, and held inside the track.
   */
  it("counts days from the reading side", () => {
    const box = { left: 100, right: 240 };
    expect(dayAtPoint(105, box, 10, 14, false)).toBe(0);
    expect(dayAtPoint(105, box, 10, 14, true)).toBe(13);
    expect(dayAtPoint(999, box, 10, 14, false)).toBe(13);
    expect(dayAtPoint(999, box, 10, 14, true)).toBe(0);
  });

  /**
   * @given The arrow keys.
   * @when They are read in each direction.
   * @then Left and right swap in Arabic, and up and down do not.
   */
  it("mirrors the sideways arrows", () => {
    expect(arrowStep("ArrowRight", false)).toEqual({ days: 1, rows: 0 });
    expect(arrowStep("ArrowRight", true)).toEqual({ days: -1, rows: 0 });
    expect(arrowStep("ArrowDown", true)).toEqual({ days: 0, rows: 1 });
    expect(arrowStep("a", false)).toBeNull();
  });
});

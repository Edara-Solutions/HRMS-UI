/** A row as measured when the drag began: `top` is counted from the top of the list. */
export interface RowBox {
  top: number;
  height: number;
}

/** How far the carried row may travel from where it started: never past either end of the list. */
export function clampCarried(rows: readonly RowBox[], from: number, offset: number): number {
  const carried = rows[from];
  const last = rows[rows.length - 1];
  const lowest = last.top + last.height - carried.top - carried.height;
  return Math.min(Math.max(offset, rows[0].top - carried.top), lowest);
}

/**
 * The position (from 1) a row would take if dropped with its top at `carriedTop`: one past every
 * other row, laid out as if the carried one were gone, whose middle is above that. Measuring from
 * where the drag began keeps it steady while rows of different heights stand aside.
 */
export function dragPosition(rows: readonly RowBox[], from: number, carriedTop: number): number {
  const gap = rows[from].height;
  const passed = rows.filter((row, index) => {
    if (index === from) return false;
    const top = index > from ? row.top - gap : row.top;
    return top + row.height / 2 < carriedTop;
  });
  return passed.length + 1;
}

/** How far each other row stands aside for a carried row bound for `position`. */
export function asideOffsets(rows: readonly RowBox[], from: number, position: number): number[] {
  const gap = rows[from].height;
  const to = position - 1;
  return rows.map((_, index) => {
    if (index > from && index <= to) return -gap;
    if (index < from && index >= to) return gap;
    return 0;
  });
}

/** A CSS time, `180ms` or `.18s`, in milliseconds; a build rewrites one as the other. */
export function cssMilliseconds(time: string): number | undefined {
  const amount = Number.parseFloat(time);
  if (Number.isNaN(amount)) return undefined;
  return time.trim().endsWith("ms") ? amount : amount * 1000;
}

const edgeZone = 64;
const topSpeed = 900;

/**
 * Pixels per second to scroll while the pointer is near an edge of the scrolling area, growing
 * towards the edge and beyond it. Negative scrolls up.
 */
export function edgeScrollSpeed(pointerY: number, area: { top: number; bottom: number }): number {
  const zone = Math.min(edgeZone, (area.bottom - area.top) / 4);
  if (zone <= 0) return 0;
  const above = area.top + zone - pointerY;
  if (above > 0) return -topSpeed * Math.min(1, above / zone);
  const below = pointerY - (area.bottom - zone);
  return below > 0 ? topSpeed * Math.min(1, below / zone) : 0;
}

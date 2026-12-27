/** Wall-clock arithmetic on "HH:mm", free of dates. */
export const MINUTES_PER_DAY = 24 * 60;

export const minuteOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/**
 * A period in minutes from the start of its day, or null while it has no usable times. An end
 * before the start is on the next day.
 */
export function span({ start, end }: { start: string; end: string }) {
  if (!start || !end || start === end) return null;
  const from = minuteOfDay(start);
  const to = minuteOfDay(end);
  return { from, to: to < from ? to + MINUTES_PER_DAY : to };
}
